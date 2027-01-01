import type { Request, Response } from "express";
import bcrypt from "bcryptjs";

import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/prisma.js";
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
} from "./auth.validation.js";
import { recordAudit, getRequestIp } from "../../utils/audit.js";
import { setRefreshCookie, clearRefreshCookie } from "../../utils/cookies.js";
import {
  createAccessToken,
  issueRefreshToken,
  revokeAllUserRefreshTokens,
  revokeRefreshTokenByValue,
  rotateRefreshToken,
  REFRESH_COOKIE_NAME,
} from "../../utils/tokens.js";

const LOCKOUT_THRESHOLD = 5;
const LOCKOUT_MINUTES = 15;

function createSlug(name: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

  return base || "restaurant";
}

export async function register(req: Request, res: Response) {
  const parsed = registerSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid registration details.",
      errors: parsed.error.flatten(),
    });
  }

  const { restaurantName, managerName, email, password, phone } = parsed.data;
  const ip = getRequestIp(req);

  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const slug = createSlug(restaurantName);

    const trialDays = Number(process.env.BILLING_TRIAL_DAYS ?? 14);
    const trialEndsAt = new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000);

    const result = await prisma.$transaction(async (tx) => {
      const restaurant = await tx.restaurant.create({
        data: {
          name: restaurantName,
          slug,
          email,
          phone,
          subscriptionStatus: "TRIALING",
          trialEndsAt,
        },
      });

      const user = await tx.user.create({
        data: {
          restaurantId: restaurant.id,
          name: managerName,
          email,
          passwordHash,
          role: "MANAGER",
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          restaurantId: true,
        },
      });

      await recordAudit({
        restaurantId: restaurant.id,
        actorId: user.id,
        action: "RESTAURANT_REGISTERED",
        entityType: "RESTAURANT",
        entityId: restaurant.id,
        details: { slug: restaurant.slug, managerEmail: user.email },
        ipAddress: ip,
        tx,
      });

      return { restaurant, user };
    });

    const accessToken = createAccessToken({
      id: result.user.id,
      restaurantId: result.user.restaurantId,
    });
    const refresh = await issueRefreshToken({
      id: result.user.id,
      restaurantId: result.user.restaurantId,
    });

    setRefreshCookie(res, refresh.raw, refresh.expiresAt);

    return res.status(201).json({
      message: "Restaurant registered successfully.",
      accessToken,
      user: result.user,
      restaurant: {
        id: result.restaurant.id,
        name: result.restaurant.name,
        slug: result.restaurant.slug,
        currency: result.restaurant.currency,
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return res.status(409).json({
        message:
          "A restaurant with this name or an account with this email already exists.",
      });
    }

    console.error("Registration error:", error);

    return res.status(500).json({
      message: "Unable to register restaurant.",
    });
  }
}

export async function login(req: Request, res: Response) {
  const parsed = loginSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid login details.",
      errors: parsed.error.flatten(),
    });
  }

  const { restaurantSlug, email, password } = parsed.data;
  const ip = getRequestIp(req);

  const unauthorized = () =>
    res.status(401).json({
      message: "Invalid restaurant, email, or password.",
    });

  try {
    const user = await prisma.user.findFirst({
      where: {
        email,
        restaurant: { slug: restaurantSlug.toLowerCase() },
      },
      include: {
        restaurant: {
          select: { id: true, name: true, slug: true, currency: true, isActive: true },
        },
      },
    });

    if (!user) return unauthorized();
    // A platform admin never logs in through the restaurant-scoped flow.
    if (user.role === "SUPER_ADMIN") return unauthorized();
    // Deactivated restaurant → no login (manager, waiter or chef).
    if (!user.restaurant.isActive) return unauthorized();

    const now = new Date();

    if (user.lockedUntil && user.lockedUntil > now) {
      await recordAudit({
        restaurantId: user.restaurantId,
        actorId: null,
        action: "LOGIN_LOCKED",
        entityType: "USER",
        entityId: user.id,
        details: { lockedUntil: user.lockedUntil.toISOString() },
        ipAddress: ip,
      });
      return unauthorized();
    }

    if (!user.isActive) {
      return unauthorized();
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);

    if (!passwordMatches) {
      const baseAttempts =
        user.lockedUntil && user.lockedUntil <= now
          ? 0
          : user.failedLoginAttempts;
      const newAttempts = baseAttempts + 1;
      const newLockedUntil =
        newAttempts >= LOCKOUT_THRESHOLD
          ? new Date(now.getTime() + LOCKOUT_MINUTES * 60 * 1000)
          : null;

      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: newAttempts,
          lockedUntil: newLockedUntil,
        },
      });

      await recordAudit({
        restaurantId: user.restaurantId,
        actorId: null,
        action: newLockedUntil ? "ACCOUNT_LOCKED" : "LOGIN_FAILED",
        entityType: "USER",
        entityId: user.id,
        details: {
          attempts: newAttempts,
          lockedUntil: newLockedUntil?.toISOString() ?? null,
        },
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

    const accessToken = createAccessToken({
      id: user.id,
      restaurantId: user.restaurantId,
    });
    const refresh = await issueRefreshToken({
      id: user.id,
      restaurantId: user.restaurantId,
    });

    await recordAudit({
      restaurantId: user.restaurantId,
      actorId: user.id,
      action: "LOGIN_SUCCESS",
      entityType: "USER",
      entityId: user.id,
      ipAddress: ip,
    });

    setRefreshCookie(res, refresh.raw, refresh.expiresAt);

    return res.status(200).json({
      message: "Login successful.",
      accessToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        restaurantId: user.restaurantId,
      },
      restaurant: user.restaurant,
    });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({ message: "Unable to log in." });
  }
}

export async function refresh(req: Request, res: Response) {
  const cookies = req.cookies as Record<string, string> | undefined;
  const raw = cookies?.[REFRESH_COOKIE_NAME];
  const ip = getRequestIp(req);

  if (!raw) {
    return res.status(401).json({
      message: "No refresh token supplied.",
    });
  }

  try {
    const result = await rotateRefreshToken(raw);

    if (result.status === "ok") {
      const accessToken = createAccessToken({
        id: result.userId,
        restaurantId: result.restaurantId,
      });

      await recordAudit({
        restaurantId: result.restaurantId,
        actorId: result.userId,
        action: "TOKEN_REFRESHED",
        entityType: "USER",
        entityId: result.userId,
        ipAddress: ip,
      });

      setRefreshCookie(res, result.raw, result.expiresAt);

      return res.status(200).json({
        message: "Access token refreshed.",
        accessToken,
      });
    }

    if (result.status === "reused") {
      await recordAudit({
        restaurantId: result.restaurantId,
        actorId: null,
        action: "REFRESH_REUSE_DETECTED",
        entityType: "USER",
        entityId: result.userId,
        details: { consequence: "all_tokens_revoked" },
        ipAddress: ip,
      });
      clearRefreshCookie(res);
      return res.status(401).json({
        message: "Refresh token reuse detected. All sessions revoked.",
      });
    }

    clearRefreshCookie(res);
    return res.status(401).json({
      message: "Invalid or expired refresh token.",
    });
  } catch (error) {
    console.error("Refresh error:", error);
    return res.status(500).json({ message: "Unable to refresh token." });
  }
}

export async function logout(req: Request, res: Response) {
  const cookies = req.cookies as Record<string, string> | undefined;
  const raw = cookies?.[REFRESH_COOKIE_NAME];
  const ip = getRequestIp(req);

  try {
    if (raw) {
      await revokeRefreshTokenByValue(raw);
      if (req.auth) {
        await recordAudit({
          restaurantId: req.auth.restaurantId,
          actorId: req.auth.userId,
          action: "LOGOUT",
          entityType: "USER",
          entityId: req.auth.userId,
          ipAddress: ip,
        });
      }
    }

    clearRefreshCookie(res);
    return res.status(200).json({ message: "Logged out." });
  } catch (error) {
    console.error("Logout error:", error);
    return res.status(500).json({ message: "Unable to log out." });
  }
}

export async function logoutAll(req: Request, res: Response) {
  if (!req.auth) {
    return res.status(401).json({ message: "Authentication required." });
  }

  const ip = getRequestIp(req);

  try {
    const count = await revokeAllUserRefreshTokens(
      req.auth.userId,
      req.auth.restaurantId
    );

    await recordAudit({
      restaurantId: req.auth.restaurantId,
      actorId: req.auth.userId,
      action: "LOGOUT_ALL",
      entityType: "USER",
      entityId: req.auth.userId,
      details: { revokedCount: count },
      ipAddress: ip,
    });

    clearRefreshCookie(res);
    return res.status(200).json({
      message: "All sessions revoked.",
      revokedCount: count,
    });
  } catch (error) {
    console.error("Logout-all error:", error);
    return res.status(500).json({ message: "Unable to revoke sessions." });
  }
}

export async function changePassword(req: Request, res: Response) {
  if (!req.auth) {
    return res.status(401).json({ message: "Authentication required." });
  }

  const parsed = changePasswordSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid password change request.",
      errors: parsed.error.flatten(),
    });
  }

  const { currentPassword, newPassword } = parsed.data;
  const ip = getRequestIp(req);

  try {
    const user = await prisma.user.findUnique({
      where: { id: req.auth.userId },
      select: { id: true, restaurantId: true, passwordHash: true },
    });

    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    const currentMatches = await bcrypt.compare(
      currentPassword,
      user.passwordHash
    );

    if (!currentMatches) {
      return res.status(400).json({
        message: "Current password is incorrect.",
      });
    }

    const sameAsOld = await bcrypt.compare(newPassword, user.passwordHash);
    if (sameAsOld) {
      return res.status(400).json({
        message: "New password must differ from the current password.",
      });
    }

    const newHash = await bcrypt.hash(newPassword, 12);

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: newHash },
      });

      await tx.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      await recordAudit({
        restaurantId: user.restaurantId,
        actorId: user.id,
        action: "PASSWORD_CHANGED",
        entityType: "USER",
        entityId: user.id,
        ipAddress: ip,
        tx,
      });
    });

    clearRefreshCookie(res);
    return res.status(200).json({
      message: "Password changed. Please sign in again.",
    });
  } catch (error) {
    console.error("Change password error:", error);
    return res.status(500).json({
      message: "Unable to change password.",
    });
  }
}
