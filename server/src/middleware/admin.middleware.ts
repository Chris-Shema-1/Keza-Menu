/**
 * Platform admin authentication middleware.
 *
 * Reuses the same JWT shape as restaurant staff. The only difference is that
 * we do NOT require the user's restaurant to be active, because SUPER_ADMIN
 * lives in a sentinel platform row that is deliberately inactive.
 *
 * After this middleware, req.auth is set the same way as `authenticate`, so
 * downstream handlers can share types.
 */

import type { Request, Response, NextFunction } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";

import { prisma } from "../config/prisma.js";

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be configured with at least 32 characters.");
}

type TokenPayload = JwtPayload & {
  userId: string;
  restaurantId: string;
};

export async function requireSuperAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Authentication required." });
  }

  const token = authorization.slice(7);

  try {
    const decoded = jwt.verify(token, JWT_SECRET!);
    if (
      typeof decoded === "string" ||
      typeof (decoded as TokenPayload).userId !== "string" ||
      typeof (decoded as TokenPayload).restaurantId !== "string"
    ) {
      return res.status(401).json({ message: "Invalid authentication token." });
    }
    const payload = decoded as TokenPayload;

    // Fetch from DB (fresh role) — no restaurant.isActive check here, since
    // the sentinel platform restaurant is deliberately isActive=false.
    const user = await prisma.user.findFirst({
      where: {
        id: payload.userId,
        restaurantId: payload.restaurantId,
        isActive: true,
        role: "SUPER_ADMIN",
      },
      select: { id: true, restaurantId: true, role: true },
    });

    if (!user) {
      // Either the token is for a non-admin, or the admin was deactivated.
      return res.status(403).json({ message: "Platform administrator access required." });
    }

    req.auth = {
      userId: user.id,
      restaurantId: user.restaurantId,
      role: "SUPER_ADMIN",
    };

    return next();
  } catch (error) {
    if (
      error instanceof Error &&
      error.name !== "JsonWebTokenError" &&
      error.name !== "TokenExpiredError" &&
      error.name !== "NotBeforeError"
    ) {
      console.error("Admin auth error:", error);
      return res.status(500).json({ message: "Unable to authenticate request." });
    }
    return res.status(401).json({ message: "Invalid or expired authentication token." });
  }
}
