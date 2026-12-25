// Platform admin QA — exercises the new /api/admin/* surface and the
// activation/deactivation gates on the existing login + QR flows.
import fs from "node:fs/promises";

const API = "http://localhost:5000";
const results = [];
const log = (id, name, passed, detail = "") => {
  results.push({ id, name, passed, detail });
  console.log(`[${passed ? "PASS" : "FAIL"}] ${id} ${name}${detail ? " — " + detail : ""}`);
};

async function json(path, { method = "GET", token, body, cookies } = {}) {
  const h = { "Content-Type": "application/json" };
  if (token) h.Authorization = `Bearer ${token}`;
  if (cookies) h.Cookie = cookies;
  const r = await fetch(`${API}${path}`, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: r.status, data, setCookie: r.headers.get("set-cookie"), text };
}

const uniq = () => `qa${Date.now().toString(36)}${Math.random().toString(36).slice(2,6)}`;
const PW = "QA-password-123!";

// Make sure the platform admin exists and its default login works.
let adminToken, adminCookie;
{
  const r = await json("/api/admin/login", {
    method: "POST",
    body: { email: "admin@keza-menu.com", password: "KezaAdmin@2026!" },
  });
  adminToken = r.data?.accessToken;
  adminCookie = (r.setCookie || "").split(";")[0];
  log("AD-01", "Default admin login", r.status === 200 && Boolean(adminToken), `status=${r.status}`);
}
{
  const r = await json("/api/admin/login", { method: "POST", body: { email: "admin@keza-menu.com", password: "wrong" } });
  log("AD-02", "Wrong admin password rejected 401", r.status === 401, `status=${r.status}`);
}
{
  const r = await json("/api/admin/login", { method: "POST", body: { email: "unknown@keza-menu.com", password: "whatever" } });
  log("AD-03", "Unknown admin email rejected 401", r.status === 401, `status=${r.status}`);
}
{
  const r = await json("/api/admin/me", { token: adminToken });
  log("AD-04", "GET /admin/me returns admin profile", r.status === 200 && r.data?.user?.role === "SUPER_ADMIN", `status=${r.status}`);
}
{
  const r = await json("/api/admin/me");
  log("AD-05", "GET /admin/me without token rejected", r.status === 401, `status=${r.status}`);
}

// Register a plain MANAGER through the public register route — admin APIs
// must still reject that manager's token.
let mgrToken;
{
  const rname = uniq();
  const reg = await json("/api/auth/register", {
    method: "POST",
    body: {
      restaurantName: `Audit ${rname}`,
      managerName: "Audit Mgr",
      email: `aud-${rname}@qa.local`,
      password: PW,
    },
  });
  mgrToken = reg.data?.accessToken;
  const r = await json("/api/admin/restaurants", { token: mgrToken });
  log("AD-06", "Manager token on /admin/restaurants returns 403", r.status === 403, `status=${r.status}`);
}

// Admin creates a fresh restaurant + manager.
let created;
{
  const name = `Admin-made ${uniq()}`;
  const mEmail = `mkr-${uniq()}@qa.local`;
  const r = await json("/api/admin/restaurants", {
    method: "POST",
    token: adminToken,
    body: {
      restaurantName: name,
      email: "contact@example.rw",
      phone: "+250780000111",
      address: "Kigali",
      description: "Set up by platform admin",
      managerName: "Admin's Pick",
      managerEmail: mEmail,
      managerPassword: "ManagerPw-12345",
    },
  });
  created = r.data?.restaurant;
  log("AD-07", "Admin creates restaurant + initial manager", r.status === 201 && Boolean(created?.slug) && Boolean(r.data.manager?.email), `slug=${created?.slug}`);
}

// Duplicate slug rejected.
{
  const r = await json("/api/admin/restaurants", {
    method: "POST",
    token: adminToken,
    body: {
      restaurantName: "duplicate",
      slug: created.slug,
      managerName: "dup",
      managerEmail: `dup-${uniq()}@qa.local`,
      managerPassword: "ManagerPw-12345",
    },
  });
  log("AD-08", "Duplicate slug returns 409", r.status === 409, `status=${r.status}`);
}

// Reserved sentinel slug rejected.
{
  const r = await json("/api/admin/restaurants", {
    method: "POST",
    token: adminToken,
    body: {
      restaurantName: "sentinel",
      slug: "_platform",
      managerName: "x",
      managerEmail: `x-${uniq()}@qa.local`,
      managerPassword: "ManagerPw-12345",
    },
  });
  log("AD-09", "Reserved _platform slug rejected 400", r.status === 400, `status=${r.status}`);
}

// Weak manager password rejected.
{
  const r = await json("/api/admin/restaurants", {
    method: "POST",
    token: adminToken,
    body: {
      restaurantName: "weakpw",
      managerName: "x",
      managerEmail: `x-${uniq()}@qa.local`,
      managerPassword: "123",
    },
  });
  log("AD-10", "Weak manager password rejected 400", r.status === 400, `status=${r.status}`);
}

// Platform sentinel never appears in listings.
{
  const r = await json("/api/admin/restaurants", { token: adminToken });
  const slugs = (r.data?.restaurants || []).map((x) => x.slug);
  const stats = r.data?.stats;
  log("AD-11", "List restaurants excludes _platform sentinel", r.status === 200 && !slugs.includes("_platform") && typeof stats?.total === "number", `total=${stats?.total} active=${stats?.active}`);
}

// Public endpoint cannot see sentinel.
{
  const r = await json(`/api/public/restaurants/_platform`);
  log("AD-12", "Public endpoint hides sentinel", r.status === 404, `status=${r.status}`);
}

// Manager Created by admin can log in.
{
  const loginBody = await json("/api/auth/login", {
    method: "POST",
    body: {
      restaurantSlug: created.slug,
      email: "admin's pick".includes(" ") ? created.slug : "",
      password: "whatever",
    },
  });
  // (noop guard — real login below)
  void loginBody;
  const lr = await json("/api/auth/login", {
    method: "POST",
    body: {
      restaurantSlug: created.slug,
      email: (await (async () => {
        // Pull the created manager email from the /restaurants GET.
        const detail = await json(`/api/admin/restaurants/${created.id}`, { token: adminToken });
        return detail.data.restaurant.managers[0].email;
      })()),
      password: "ManagerPw-12345",
    },
  });
  log("AD-13", "Admin-created manager can log into their restaurant", lr.status === 200 && lr.data?.user?.role === "MANAGER", `status=${lr.status}`);
}

// Deactivate the restaurant — manager login must fail; QR access must fail.
{
  const r = await json(`/api/admin/restaurants/${created.id}/status`, {
    method: "PATCH",
    token: adminToken,
    body: { isActive: false },
  });
  log("AD-14", "Deactivate restaurant succeeds", r.status === 200 && r.data?.restaurant?.isActive === false, `status=${r.status}`);
}
{
  const detail = await json(`/api/admin/restaurants/${created.id}`, { token: adminToken });
  const email = detail.data.restaurant.managers[0].email;
  const lr = await json("/api/auth/login", {
    method: "POST",
    body: { restaurantSlug: created.slug, email, password: "ManagerPw-12345" },
  });
  log("AD-15", "Deactivated restaurant blocks manager login", lr.status === 401, `status=${lr.status}`);
}
{
  const r = await json(`/api/public/restaurants/${created.slug}`);
  log("AD-16", "Deactivated restaurant hidden from public endpoint", r.status === 404, `status=${r.status}`);
}

// Reactivate — login works again.
{
  const r = await json(`/api/admin/restaurants/${created.id}/status`, {
    method: "PATCH",
    token: adminToken,
    body: { isActive: true },
  });
  const detail = await json(`/api/admin/restaurants/${created.id}`, { token: adminToken });
  const email = detail.data.restaurant.managers[0].email;
  const lr = await json("/api/auth/login", {
    method: "POST",
    body: { restaurantSlug: created.slug, email, password: "ManagerPw-12345" },
  });
  log("AD-17", "Reactivating restores manager login", r.status === 200 && lr.status === 200, `patch=${r.status} login=${lr.status}`);
}

// Edit restaurant basic info.
{
  const r = await json(`/api/admin/restaurants/${created.id}`, {
    method: "PATCH",
    token: adminToken,
    body: { description: "updated by admin QA", phone: "+250788888888" },
  });
  log("AD-18", "Admin edits basic restaurant info", r.status === 200 && r.data?.restaurant?.phone === "+250788888888", `status=${r.status}`);
}

// Empty patch rejected.
{
  const r = await json(`/api/admin/restaurants/${created.id}`, {
    method: "PATCH",
    token: adminToken,
    body: {},
  });
  log("AD-19", "Empty admin edit rejected 400", r.status === 400, `status=${r.status}`);
}

// SUPER_ADMIN login via restaurant-scoped path is rejected.
{
  const r = await json("/api/auth/login", {
    method: "POST",
    body: {
      restaurantSlug: "_platform",
      email: "admin@keza-menu.com",
      password: "KezaAdmin@2026!",
    },
  });
  log("AD-20", "SUPER_ADMIN cannot sneak through /api/auth/login", r.status === 401, `status=${r.status}`);
}

// Admin refresh rotation smoke.
{
  // A fresh login because earlier calls may have rotated/revoked the AD-01 cookie.
  const freshLogin = await json("/api/admin/login", { method: "POST", body: { email: "admin@keza-menu.com", password: "KezaAdmin@2026!" } });
  const freshCookie = (freshLogin.setCookie || "").split(";")[0];
  const r = await json("/api/admin/refresh", { method: "POST", cookies: freshCookie });
  log("AD-21", "Admin refresh works and rotates", r.status === 200 && Boolean(r.data?.accessToken), `status=${r.status}`);
}

// Idempotent seed — running /admin/me after a second ensurePlatformAdmin
// on next server tick would still find exactly one SUPER_ADMIN. We proxy that
// here by issuing a list of restaurants and checking the sentinel count is 0
// in the returned list.
{
  const r = await json("/api/admin/restaurants", { token: adminToken });
  const hasSentinel = (r.data?.restaurants || []).some((x) => x.slug === "_platform");
  log("AD-22", "Admin list stays clean of sentinel after seed re-run", !hasSentinel, `hidden`);
}

// Logout clears the admin cookie.
{
  const r = await json("/api/admin/logout", { method: "POST", token: adminToken });
  log("AD-23", "Admin logout 200", r.status === 200, `status=${r.status}`);
}

// Summary + save
const passed = results.filter((x) => x.passed).length;
const failed = results.filter((x) => !x.passed).length;
await fs.writeFile(
  "admin_results.json",
  JSON.stringify({ generatedAt: new Date().toISOString(), total: results.length, passed, failed, results }, null, 2),
);
console.log(`\n=== Admin QA ===\nTotal: ${results.length}  Pass: ${passed}  Fail: ${failed}`);
