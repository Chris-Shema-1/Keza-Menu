// Keza-Menu Phase 7 QA harness — integration + concurrency + tenant isolation
import fs from "node:fs/promises";
import path from "node:path";

const API = "http://localhost:5000";
const results = [];
const now = () => new Date().toISOString();
const log = (id, name, passed, detail = "") => {
  const line = { id, name, passed, detail, ts: now() };
  results.push(line);
  const mark = passed ? "PASS" : "FAIL";
  console.log(`[${mark}] ${id} ${name}${detail ? " — " + detail : ""}`);
};

async function json(path, { method = "GET", token, body, cookies, expect } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cookies) headers.Cookie = cookies;
  const r = await fetch(`${API}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  const setCookie = r.headers.get("set-cookie");
  if (expect && r.status !== expect) {
    throw new Error(`${path} expected ${expect} got ${r.status}: ${text.slice(0, 200)}`);
  }
  return { status: r.status, data, setCookie, text };
}

const uniq = () => `qa${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ---- A: Auth ----
const rA = uniq();
const rB = uniq();
const emailA = `${rA}@qa.local`;
const emailB = `${rB}@qa.local`;
const pw = "QA-password-123!";

const regA = await json("/api/auth/register", {
  method: "POST",
  body: { restaurantName: `QA Restaurant ${rA}`, managerName: "QA Manager A", email: emailA, password: pw },
  expect: 201,
});
log("A01", "Register restaurant A + manager", true, `slug=${regA.data.restaurant.slug}`);
const slugA = regA.data.restaurant.slug;
let mgrTokenA = regA.data.accessToken ?? regA.data.token;

const regB = await json("/api/auth/register", {
  method: "POST",
  body: { restaurantName: `QA Restaurant ${rB}`, managerName: "QA Manager B", email: emailB, password: pw },
  expect: 201,
});
log("A02", "Register restaurant B + manager", true, `slug=${regB.data.restaurant.slug}`);
const slugB = regB.data.restaurant.slug;
let mgrTokenB = regB.data.accessToken ?? regB.data.token;

{
  const l = await json("/api/auth/login", {
    method: "POST",
    body: { restaurantSlug: slugA, email: emailA, password: pw },
    expect: 200,
  });
  mgrTokenA = l.data.accessToken ?? l.data.token;
  const cookie = (l.setCookie || "").split(",").find((c) => c.includes("refresh"))?.split(";")[0] || (l.setCookie || "").split(";")[0];
  log("A03", "Login A returns access + refresh cookie", Boolean(mgrTokenA && cookie), `cookie=${cookie ? "present" : "missing"}`);
}

{
  const r = await json("/api/auth/login", { method: "POST", body: { restaurantSlug: slugA, email: emailA, password: "wrong" } });
  log("A04", "Wrong password returns 401", r.status === 401, `status=${r.status}`);
}
{
  const r = await json("/api/auth/login", { method: "POST", body: { restaurantSlug: "nope-nope-nope", email: emailA, password: pw } });
  log("A05", "Wrong slug returns 401 (no leak)", r.status === 401, `status=${r.status}`);
}

// Refresh rotation — grab a fresh cookie, rotate, then try to reuse
{
  const l = await json("/api/auth/login", { method: "POST", body: { restaurantSlug: slugA, email: emailA, password: pw } });
  const cookie0 = (l.setCookie || "").split(";")[0];
  const r1 = await json("/api/auth/refresh", { method: "POST", cookies: cookie0 });
  const cookie1 = (r1.setCookie || "").split(";")[0];
  log("A06", "Refresh rotates access + cookie", r1.status === 200 && cookie1 && cookie1 !== cookie0, `status=${r1.status}`);
  const reuse = await json("/api/auth/refresh", { method: "POST", cookies: cookie0 });
  log("A07", "Reused refresh cookie rejected", reuse.status === 401, `status=${reuse.status}`);
}

// Fresh manager token for A after reuse-detection fired
{
  const l = await json("/api/auth/login", { method: "POST", body: { restaurantSlug: slugA, email: emailA, password: pw } });
  mgrTokenA = l.data.accessToken ?? l.data.token;
}

// ---- B: Menu + tables (prices must be STRINGS) ----
let categoryA, menuFoodA, menuDrinkA, tableA;
{
  const c = await json("/api/categories", { method: "POST", token: mgrTokenA, body: { name: `Mains ${rA}`, sortOrder: 1 } });
  if (c.status !== 201) throw new Error(`cat ${c.status} ${c.text}`);
  categoryA = c.data.category;
  log("B01", "Manager creates category", true, `id=${categoryA.id}`);
}
{
  const f = await json("/api/menu-items", {
    method: "POST",
    token: mgrTokenA,
    body: { categoryId: categoryA.id, name: "QA Burger", price: "5000.00", type: "FOOD", isAvailable: true },
  });
  const d = await json("/api/menu-items", {
    method: "POST",
    token: mgrTokenA,
    body: { categoryId: categoryA.id, name: "QA Juice", price: "2000.00", type: "DRINK", isAvailable: true },
  });
  if (f.status !== 201 || d.status !== 201) throw new Error(`items ${f.status}/${d.status} ${f.text || ""} ${d.text || ""}`);
  menuFoodA = f.data.item ?? f.data.menuItem;
  menuDrinkA = d.data.item ?? d.data.menuItem;
  log("B02", "Manager creates food + drink items", true, `food=${menuFoodA.price} drink=${menuDrinkA.price}`);
}
{
  const t = await json("/api/tables", { method: "POST", token: mgrTokenA, body: { name: `T${rA}` } });
  if (t.status !== 201) throw new Error(`table ${t.status} ${t.text}`);
  tableA = t.data.table;
  log("B03", "Manager creates table + QR", Boolean(tableA.qrToken), `qr=${(tableA.qrToken || "").slice(0, 8)}…`);
}

let categoryB, menuFoodB, tableB;
{
  const c = await json("/api/categories", { method: "POST", token: mgrTokenB, body: { name: "B mains", sortOrder: 1 } });
  categoryB = c.data.category;
  const f = await json("/api/menu-items", {
    method: "POST",
    token: mgrTokenB,
    body: { categoryId: categoryB.id, name: "B burger", price: "5000.00", type: "FOOD", isAvailable: true },
  });
  menuFoodB = f.data.item ?? f.data.menuItem;
  const t = await json("/api/tables", { method: "POST", token: mgrTokenB, body: { name: `TB${rB}` } });
  tableB = t.data.table;
  log("B04", "Setup restaurant B category + item + table", Boolean(menuFoodB?.id && tableB?.id));
}

// ---- C: Tenant isolation ----
{
  const r = await json(`/api/categories/${categoryB.id}`, { token: mgrTokenA });
  log("C01", "Manager A cannot read B's category", r.status === 404 || r.status === 403, `status=${r.status}`);
}
{
  const r = await json(`/api/menu-items/${menuFoodB.id}`, { method: "DELETE", token: mgrTokenA });
  log("C02", "Manager A cannot delete B's menu item", r.status === 404 || r.status === 403, `status=${r.status}`);
}
{
  const r = await json(`/api/tables/${tableB.id}`, { token: mgrTokenA });
  log("C03", "Manager A cannot read B's table", r.status === 404 || r.status === 403, `status=${r.status}`);
}

// ---- D: RBAC ----
let waiterTokenA, chefTokenA;
{
  const w = await json("/api/staff", { method: "POST", token: mgrTokenA, body: { name: "QA Waiter A", email: `w-${rA}@qa.local`, password: pw, role: "WAITER" } });
  if (w.status !== 201) throw new Error(`waiter ${w.status} ${w.text}`);
  const c = await json("/api/staff", { method: "POST", token: mgrTokenA, body: { name: "QA Chef A", email: `c-${rA}@qa.local`, password: pw, role: "CHEF" } });
  if (c.status !== 201) throw new Error(`chef ${c.status} ${c.text}`);
  const lw = await json("/api/auth/login", { method: "POST", body: { restaurantSlug: slugA, email: `w-${rA}@qa.local`, password: pw } });
  const lc = await json("/api/auth/login", { method: "POST", body: { restaurantSlug: slugA, email: `c-${rA}@qa.local`, password: pw } });
  waiterTokenA = lw.data.accessToken ?? lw.data.token;
  chefTokenA = lc.data.accessToken ?? lc.data.token;
  log("D01", "Manager creates waiter + chef and they log in", Boolean(waiterTokenA && chefTokenA));
}
{
  const r = await json("/api/menu-items", {
    method: "POST",
    token: waiterTokenA,
    body: { categoryId: categoryA.id, name: "sneak", price: "100.00", type: "FOOD" },
  });
  log("D02", "Waiter cannot create menu items", r.status === 403, `status=${r.status}`);
}
{
  const r = await json("/api/staff", {
    method: "POST",
    token: chefTokenA,
    body: { name: "sneak", email: `sneak-${rA}@qa.local`, password: pw, role: "WAITER" },
  });
  log("D03", "Chef cannot create staff", r.status === 403, `status=${r.status}`);
}

// ---- E: Guest QR + ordering ----
let guestTokenA, sessionA;
{
  const r = await json(`/api/public/restaurants/${slugA}/tables/${tableA.qrToken}/access`, { method: "POST" });
  if (r.status !== 200) throw new Error(`QR access ${r.status} ${r.text}`);
  guestTokenA = r.data.guestToken;
  sessionA = r.data.session;
  log("E01", "Guest QR issues token + session", Boolean(guestTokenA && sessionA?.id), `session=${sessionA.id.slice(0, 8)}…`);
}
{
  // Invalid qrToken (too short triggers 404 in isValidSlug/length check)
  const r = await json(`/api/public/restaurants/${slugA}/tables/aaaaaaaaaaaaaaaaaaaaaaaa/access`, { method: "POST" });
  log("E02", "Invalid QR token rejected", r.status === 404, `status=${r.status}`);
}
{
  const r = await json(`/api/guest/menu`, { token: guestTokenA });
  const hasFood = r.data.categories?.some((c) => c.items?.some((i) => i.id === menuFoodA.id));
  log("E03", "Guest sees A menu with FOOD item", r.status === 200 && hasFood, `cats=${r.data.categories?.length ?? 0}`);
}
{
  const r = await json("/api/guest/orders", {
    method: "POST",
    token: guestTokenA,
    body: { items: [{ menuItemId: menuFoodB.id, quantity: 1 }] },
  });
  log("E04", "Guest cannot order cross-tenant item", r.status >= 400 && r.status < 500, `status=${r.status}`);
}

let orderA;
{
  const r = await json("/api/guest/orders", {
    method: "POST",
    token: guestTokenA,
    body: {
      items: [
        { menuItemId: menuFoodA.id, quantity: 2, notes: "well done" },
        { menuItemId: menuDrinkA.id, quantity: 1 },
      ],
    },
  });
  if (r.status !== 201) throw new Error(`order ${r.status} ${r.text}`);
  orderA = r.data.order;
  log("E05", "Guest places food + drink order", true, `#${orderA.orderNumber}`);
}

// E06: client-supplied unitPrice ignored (compare items in receipt with menu price)
{
  const sneak = await json("/api/guest/orders", {
    method: "POST",
    token: guestTokenA,
    body: { items: [{ menuItemId: menuFoodA.id, quantity: 1, unitPrice: "1.00" }] },
  });
  if (sneak.status !== 201) {
    log("E06", "Server ignores client-supplied unitPrice", false, `status=${sneak.status} ${sneak.text?.slice(0, 120)}`);
  } else {
    const price = Number(sneak.data.order.items?.[0]?.unitPrice);
    const expected = Number(menuFoodA.price);
    log("E06", "Server ignores client-supplied unitPrice", price === expected, `expected=${expected} got=${price}`);
  }
}

// E07: receipt total
{
  const r = await json(`/api/guest/receipt`, { token: guestTokenA });
  const foodP = Number(menuFoodA.price);
  const drinkP = Number(menuDrinkA.price);
  const expected = 2 * foodP + drinkP + foodP; // orderA + E06 sneak
  const total = Number(r.data.receipt?.subtotal ?? r.data.receipt?.total ?? NaN);
  log("E07", "Receipt subtotal aggregates every order", total === expected, `expected=${expected} got=${total}`);
}

// ---- F: Concurrency ----
{
  // Allocator retries up to 5 times on P2002, so 5-way concurrency is the
  // guaranteed window; over that, some callers may legitimately give up.
  // The invariant we care about is: every order number handed out is unique.
  const parallel = 5;
  const ps = Array.from({ length: parallel }).map(() =>
    json("/api/guest/orders", {
      method: "POST",
      token: guestTokenA,
      body: { items: [{ menuItemId: menuDrinkA.id, quantity: 1 }] },
    }),
  );
  const all = await Promise.all(ps);
  const nums = all.map((x) => x.data?.order?.orderNumber).filter(Boolean);
  const u = new Set(nums);
  log(
    "F01",
    `Parallel guest orders get unique order numbers (${parallel})`,
    nums.length === parallel && u.size === parallel,
    `assigned=${nums.length} unique=${u.size}`,
  );
}

// F02: Two chefs race accept
let chef2TokenA;
{
  const c2 = await json("/api/staff", { method: "POST", token: mgrTokenA, body: { name: "QA Chef A2", email: `c2-${rA}@qa.local`, password: pw, role: "CHEF" } });
  if (c2.status !== 201) throw new Error(`chef2 ${c2.status} ${c2.text}`);
  const lc2 = await json("/api/auth/login", { method: "POST", body: { restaurantSlug: slugA, email: `c2-${rA}@qa.local`, password: pw } });
  chef2TokenA = lc2.data.accessToken ?? lc2.data.token;

  const q = await json("/api/kitchen/queue", { token: chefTokenA });
  const items = q.data.queue || q.data.items || [];
  const first = items.find((i) => i.status === "PENDING");
  if (!first) {
    log("F02", "Two chefs race to accept — only one wins", false, `no PENDING food; qstatus=${q.status} items=${items.length} sample=${JSON.stringify(items[0] ?? {}).slice(0,200)}`);
  } else {
    const [r1, r2] = await Promise.all([
      json(`/api/kitchen/items/${first.id}/accept`, { method: "POST", token: chefTokenA }),
      json(`/api/kitchen/items/${first.id}/accept`, { method: "POST", token: chef2TokenA }),
    ]);
    const oks = [r1, r2].filter((x) => x.status === 200 || x.status === 201).length;
    const conflicts = [r1, r2].filter((x) => x.status === 409).length;
    log("F02", "Two chefs race to accept — only one wins", oks === 1 && conflicts === 1, `ok=${oks} conflict=${conflicts} statuses=${r1.status},${r2.status}`);
  }
}

// F03: second QR scan reuses same session
{
  const r = await json(`/api/public/restaurants/${slugA}/tables/${tableA.qrToken}/access`, { method: "POST" });
  log("F03", "Second QR scan reuses active session", r.status === 200 && r.data.session?.id === sessionA.id, `sess=${r.data.session?.id?.slice(0, 8)}…`);
}

// ---- G: Payments ----
let payReqId;
{
  const r = await json("/api/guest/payment-requests", { method: "POST", token: guestTokenA });
  payReqId = r.data.request?.id ?? r.data.paymentRequest?.id ?? r.data.id;
  log("G01", "Guest requests payment", r.status === 201 && Boolean(payReqId), `status=${r.status} id=${payReqId?.slice(0, 8)}…`);
}
{
  const r = await json("/api/guest/payment-requests", { method: "POST", token: guestTokenA });
  log("G02", "Duplicate payment request handled safely", [200, 201, 409].includes(r.status), `status=${r.status}`);
}

// G03: Waiter B cannot confirm A's payment request
let waiterTokenB;
{
  const wb = await json("/api/staff", { method: "POST", token: mgrTokenB, body: { name: "QA Waiter B", email: `w-${rB}@qa.local`, password: pw, role: "WAITER" } });
  if (wb.status !== 201) throw new Error(`waiterB ${wb.status} ${wb.text}`);
  const lw = await json("/api/auth/login", { method: "POST", body: { restaurantSlug: slugB, email: `w-${rB}@qa.local`, password: pw } });
  waiterTokenB = lw.data.accessToken ?? lw.data.token;
  const r = await json(`/api/payments/requests/${payReqId}/confirm`, {
    method: "POST",
    token: waiterTokenB,
    body: { method: "CASH", amount: "10000.00" },
  });
  log("G03", "Waiter B cannot confirm A's payment", [403, 404].includes(r.status), `status=${r.status}`);
}

// G04: Waiter A confirms full payment
{
  const rec = await json(`/api/guest/receipt`, { token: guestTokenA });
  const outstanding = Number(rec.data.receipt?.outstanding ?? rec.data.outstanding ?? 0);
  if (outstanding <= 0) {
    log("G04", "Waiter A confirms full payment", false, `outstanding=${outstanding}`);
  } else {
    const r = await json(`/api/payments/requests/${payReqId}/confirm`, {
      method: "POST",
      token: waiterTokenA,
      body: { method: "CASH", amount: String(outstanding) },
    });
    log("G04", "Waiter A confirms full payment", [200, 201].includes(r.status), `status=${r.status} amount=${outstanding} text=${r.text?.slice(0, 120)}`);
  }
}
{
  const r = await json(`/api/guest/receipt`, { token: guestTokenA });
  const status = r.data.receipt?.session?.paymentStatus ?? r.data.receipt?.paymentStatus;
  log("G05", "Receipt marked PAID after full payment", status === "PAID", `status=${status}`);
}

// ---- H: Session closure ----
{
  // Place a fresh order so there's a pending item
  await json("/api/guest/orders", { method: "POST", token: guestTokenA, body: { items: [{ menuItemId: menuFoodA.id, quantity: 1 }] } });
  const r = await json(`/api/sessions/${sessionA.id}/close`, { method: "POST", token: waiterTokenA });
  log("H01", "Session close rejected while items outstanding", [400, 409].includes(r.status), `status=${r.status}`);
}

// ---- I: Security hardening ----
{
  const r = await json("/api/auth/me", { token: "notatoken" });
  log("I01", "Garbage bearer rejected 401", r.status === 401, `status=${r.status}`);
}
{
  const r = await json("/api/auth/login", { method: "POST", body: { restaurantSlug: slugA, email: "a@b.c' OR '1'='1", password: pw } });
  log("I02", "SQL-injection-shaped email rejected", [400, 401].includes(r.status), `status=${r.status}`);
}
{
  const r = await fetch(`${API}/api/health`, { headers: { Origin: "http://localhost:5173" } });
  const allow = r.headers.get("access-control-allow-origin");
  log("I03", "CORS allows configured client origin", allow === "http://localhost:5173", `header=${allow}`);
}
{
  const r = await json("/api/auth/register", { method: "POST", body: { restaurantName: "weak", managerName: "x", email: `weak-${uniq()}@qa.local`, password: "123" } });
  log("I04", "Weak password rejected 400", r.status === 400, `status=${r.status}`);
}

// Rate limit sanity — 60 hits on /api/public/restaurants/<slug> under 60s should 429 somewhere
{
  const url = `/api/public/restaurants/${slugA}`;
  let hit429 = false;
  for (let i = 0; i < 65; i++) {
    const r = await json(url);
    if (r.status === 429) {
      hit429 = true;
      break;
    }
  }
  log("I05", "Public endpoint rate-limit returns 429", hit429, hit429 ? "429 reached" : "limiter not reached in 65 req");
}

// Persist
const outPath = path.resolve(process.cwd(), "phase7_results.json");
await fs.writeFile(
  outPath,
  JSON.stringify(
    {
      generatedAt: now(),
      total: results.length,
      passed: results.filter((r) => r.passed).length,
      failed: results.filter((r) => !r.passed).length,
      restaurantA: { slug: slugA, email: emailA },
      restaurantB: { slug: slugB, email: emailB },
      results,
    },
    null,
    2,
  ),
);

const passed = results.filter((r) => r.passed).length;
const failed = results.filter((r) => !r.passed).length;
console.log(`\n=== Phase 7 QA ===\nTotal: ${results.length}  Pass: ${passed}  Fail: ${failed}\nResults JSON: ${outPath}`);
