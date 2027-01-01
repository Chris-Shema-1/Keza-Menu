import type { Request, Response } from "express";
import bcrypt from "bcryptjs";

import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/prisma.js";
import { recordAudit, getRequestIp } from "../../utils/audit.js";
import {
  ADMIN_REFRESH_COOKIE_NAME,
  clearAdminRefreshCookie,
  setAdminRefreshCookie,
} from "../../utils/cookies.js";
import {
  createAccessToken,
  issueRefreshToken,
  revokeAllUserRefreshTokens,
  revokeRefreshTokenByValue,
  rotateRefreshToken,
} from "../../utils/tokens.js";
import { PLATFORM_RESTAURANT_SLUG } from "./admin.seed.js";
import {
  adminLoginSchema,
  createRestaurantSchema,
  statusSchema,
  updateRestaurantSchema,
} from "./admin.validation.js";

const LOCKOUT_THRESHOLD = 5;
const LOCKOUT_MINUTES = 15;

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return base || "restaurant";
}

/* ========== AUTH ========== */

/**
 * Platform admin login. Separate endpoint from restaurant staff login because
 * admin has no restaurantSlug to type. Finds the single SUPER_ADMIN user by
 * email and verifies the password.
 */
export async function adminLogin(req: Request, res: Response) {
  const parsed = adminLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "Invalid credentials.", errors: parsed.error.flatten() });
  }
  const { email, password } = parsed.data;
  const ip = getRequestIp(req);

  const unauthorized = () => res.status(401).json({ message: "Invalid email or password." });

  try {
    const user = await prisma.user.findFirst({
      where: { email, role: "SUPER_ADMIN" },
    });
    if (!user) return unauthorized();

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      await recordAudit({
        restaurantId: user.restaurantId,
        actorId: null,
        action: "ADMIN_LOGIN_LOCKED",
        entityType: "USER",
        entityId: user.id,
        details: { lockedUntil: user.lockedUntil.toISOString() },
        ipAddress: ip,
      });
      return unauthorized();
    }
    if (!user.isActive) return unauthorized();

    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches) {
      const base = user.lockedUntil && user.lockedUntil <= now ? 0 : user.failedLoginAttempts;
      const nextAttempts = base + 1;
      const lockedUntil = nextAttempts >= LOCKOUT_THRESHOLD
        ? new Date(now.getTime() + LOCKOUT_MINUTES * 60 * 1000)
        : null;
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: nextAttempts, lockedUntil },
      });
      await recordAudit({
        restaurantId: user.restaurantId,
        actorId: null,
        action: lockedUntil ? "ADMIN_ACCOUNT_LOCKED" : "ADMIN_LOGIN_FAILED",
        entityType: "USER",
        entityId: user.id,
        details: { attempts: nextAttempts },
        ipAddress: ip,
      });
      return unauthorized();
    }

    if (user.failedLoginAttempts !== 0 || user.lockedUntil !== null) {
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });
    }

    const accessToken = createAccessToken({ id: user.id, restaurantId: user.restaurantId });
    const refresh = await issueRefreshToken({ id: user.id, restaurantId: user.restaurantId });
    setAdminRefreshCookie(res, refresh.raw, refresh.expiresAt);

    await recordAudit({
      restaurantId: user.restaurantId,
      actorId: user.id,
      action: "ADMIN_LOGIN_SUCCESS",
      entityType: "USER",
      entityId: user.id,
      ipAddress: ip,
    });

    return res.json({
      message: "Admin login successful.",
      accessToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("Admin login error:", error);
    return res.status(500).json({ message: "Unable to log in." });
  }
}

export async function adminLogout(req: Request, res: Response) {
  const userId = req.auth!.userId;
  const restaurantId = req.auth!.restaurantId;
  await revokeAllUserRefreshTokens(userId, restaurantId);
  clearAdminRefreshCookie(res);
  return res.json({ message: "Logged out." });
}

export async function adminRefresh(req: Request, res: Response) {
  const raw = req.cookies?.[ADMIN_REFRESH_COOKIE_NAME];
  if (!raw) return res.status(401).json({ message: "No admin session." });

  const result = await rotateRefreshToken(raw);
  if (result.status !== "ok") {
    clearAdminRefreshCookie(res);
    return res.status(401).json({ message: "Session expired." });
  }
  // Confirm the rotated identity is still a SUPER_ADMIN.
  const user = await prisma.user.findFirst({
    where: { id: result.userId, role: "SUPER_ADMIN", isActive: true },
    select: { id: true, name: true, email: true, role: true, restaurantId: true },
  });
  if (!user) {
    await revokeRefreshTokenByValue(result.raw);
    clearAdminRefreshCookie(res);
    return res.status(401).json({ message: "Admin no longer active." });
  }
  setAdminRefreshCookie(res, result.raw, result.expiresAt);
  const accessToken = createAccessToken({ id: user.id, restaurantId: user.restaurantId });
  return res.json({
    accessToken,
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  });
}

export async function adminMe(req: Request, res: Response) {
  const user = await prisma.user.findUnique({
    where: { id: req.auth!.userId },
    select: { id: true, name: true, email: true, role: true },
  });
  if (!user) return res.status(404).json({ message: "Not found." });
  return res.json({ user });
}

/* ========== RESTAURANTS ========== */

export async function listRestaurants(req: Request, res: Response) {
  const search = String(req.query.search ?? "").trim().toLowerCase();

  const where: Prisma.RestaurantWhereInput = {
    slug: { not: PLATFORM_RESTAURANT_SLUG },
  };
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { slug: { contains: search, mode: "insensitive" } },
    ];
  }

  const restaurants = await prisma.restaurant.findMany({
    where,
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      slug: true,
      email: true,
      phone: true,
      address: true,
      description: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
      users: {
        where: { role: "MANAGER" },
        select: { id: true, name: true, email: true, isActive: true },
        take: 1,
        orderBy: { createdAt: "asc" },
      },
    },
  });

  // Also return quick platform stats so the dashboard overview can reuse one fetch.
  const total = restaurants.length;
  const active = restaurants.filter((r) => r.isActive).length;
  return res.json({
    restaurants: restaurants.map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      manager: r.users[0] ?? null,
      users: undefined,
    })),
    stats: {
      total,
      active,
      inactive: total - active,
    },
  });
}

export async function getRestaurant(req: Request, res: Response) {
  const id = String(req.params.id ?? "");
  if (!id) return res.status(400).json({ message: "Missing id." });
  const r = await prisma.restaurant.findFirst({
    where: { id, slug: { not: PLATFORM_RESTAURANT_SLUG } },
    select: {
      id: true, name: true, slug: true, email: true, phone: true,
      address: true, description: true, isActive: true, createdAt: true, updatedAt: true,
      users: {
        where: { role: "MANAGER" },
        select: { id: true, name: true, email: true, isActive: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!r) return res.status(404).json({ message: "Restaurant not found." });
  return res.json({
    restaurant: {
      ...r,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      managers: r.users,
      users: undefined,
    },
  });
}

/**
 * Create a restaurant plus its initial manager in one transaction. If either
 * side fails (slug collision, email collision), the whole thing rolls back —
 * we never leave a restaurant without a manager.
 */
export async function createRestaurant(req: Request, res: Response) {
  const parsed = createRestaurantSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "Invalid restaurant details.", errors: parsed.error.flatten() });
  }
  const d = parsed.data;
  const ip = getRequestIp(req);

  const slug = (d.slug ?? slugify(d.restaurantName)).toLowerCase();
  if (slug === PLATFORM_RESTAURANT_SLUG) {
    return res.status(400).json({ message: "Reserved slug." });
  }

  try {
    const passwordHash = await bcrypt.hash(d.managerPassword, 12);
    const trialDays = Number(process.env.BILLING_TRIAL_DAYS ?? 14);
    const trialEndsAt = new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000);
    const result = await prisma.$transaction(async (tx) => {
      const restaurant = await tx.restaurant.create({
        data: {
          slug,
          name: d.restaurantName,
          email: d.email ?? null,
          phone: d.phone ?? null,
          address: d.address ?? null,
          description: d.description ?? null,
          isActive: true,
          subscriptionStatus: "TRIALING",
          trialEndsAt,
        },
      });
      const manager = await tx.user.create({
        data: {
          restaurantId: restaurant.id,
          name: d.managerName,
          email: d.managerEmail,
          passwordHash,
          role: "MANAGER",
          isActive: true,
        },
        select: { id: true, name: true, email: true, role: true },
      });
      return { restaurant, manager };
    });

    await recordAudit({
      restaurantId: result.restaurant.id,
      actorId: req.auth!.userId,
      action: "RESTAURANT_CREATED_BY_ADMIN",
      entityType: "RESTAURANT",
      entityId: result.restaurant.id,
      details: { slug: result.restaurant.slug, managerEmail: result.manager.email },
      ipAddress: ip,
    });

    return res.status(201).json({
      message: "Restaurant and manager created.",
      restaurant: {
        id: result.restaurant.id,
        name: result.restaurant.name,
        slug: result.restaurant.slug,
        email: result.restaurant.email,
        phone: result.restaurant.phone,
        isActive: result.restaurant.isActive,
        createdAt: result.restaurant.createdAt.toISOString(),
      },
      manager: result.manager,
      loginUrl: `/r/${result.restaurant.slug}/login`,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({
        message: "That slug or manager email is already in use.",
      });
    }
    console.error("Admin createRestaurant error:", error);
    return res.status(500).json({ message: "Unable to create restaurant." });
  }
}

export async function updateRestaurant(req: Request, res: Response) {
  const id = String(req.params.id ?? "");
  const parsed = updateRestaurantSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "Invalid update.", errors: parsed.error.flatten() });
  }
  try {
    const existing = await prisma.restaurant.findFirst({
      where: { id, slug: { not: PLATFORM_RESTAURANT_SLUG } },
      select: { id: true },
    });
    if (!existing) return res.status(404).json({ message: "Restaurant not found." });

    const updated = await prisma.restaurant.update({
      where: { id },
      data: parsed.data,
      select: {
        id: true, name: true, slug: true, email: true, phone: true,
        address: true, description: true, isActive: true, updatedAt: true,
      },
    });

    await recordAudit({
      restaurantId: id,
      actorId: req.auth!.userId,
      action: "RESTAURANT_UPDATED_BY_ADMIN",
      entityType: "RESTAURANT",
      entityId: id,
      details: parsed.data,
      ipAddress: getRequestIp(req),
    });

    return res.json({ message: "Restaurant updated.", restaurant: updated });
  } catch (error) {
    console.error("Admin updateRestaurant error:", error);
    return res.status(500).json({ message: "Unable to update restaurant." });
  }
}

/**
 * Activate / deactivate a restaurant.
 *
 * Deactivation does NOT delete historical data. It only prevents new
 * authentications and new guest sessions — the login endpoint and public QR
 * access both check restaurant.isActive. Existing open sessions and receipts
 * remain intact so no payment history is lost.
 */
export async function setRestaurantStatus(req: Request, res: Response) {
  const id = String(req.params.id ?? "");
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "Invalid status.", errors: parsed.error.flatten() });
  }
  try {
    const existing = await prisma.restaurant.findFirst({
      where: { id, slug: { not: PLATFORM_RESTAURANT_SLUG } },
      select: { id: true, isActive: true },
    });
    if (!existing) return res.status(404).json({ message: "Restaurant not found." });

    const updated = await prisma.restaurant.update({
      where: { id },
      data: { isActive: parsed.data.isActive },
      select: { id: true, slug: true, name: true, isActive: true, updatedAt: true },
    });

    await recordAudit({
      restaurantId: id,
      actorId: req.auth!.userId,
      action: parsed.data.isActive ? "RESTAURANT_ACTIVATED" : "RESTAURANT_DEACTIVATED",
      entityType: "RESTAURANT",
      entityId: id,
      ipAddress: getRequestIp(req),
    });

    return res.json({ message: "Status updated.", restaurant: updated });
  } catch (error) {
    console.error("Admin setRestaurantStatus error:", error);
    return res.status(500).json({ message: "Unable to update status." });
  }
}
