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

type UserRole = "MANAGER" | "WAITER" | "CHEF" | "SUPER_ADMIN";

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const authorization = req.headers.authorization;

  if (!authorization?.startsWith("Bearer ")) {
    return res.status(401).json({
      message: "Authentication required.",
    });
  }

  const token = authorization.slice(7);

  try {
    const decoded = jwt.verify(token, JWT_SECRET!);

    if (
      typeof decoded === "string" ||
      typeof (decoded as TokenPayload).userId !== "string" ||
      typeof (decoded as TokenPayload).restaurantId !== "string"
    ) {
      return res.status(401).json({
        message: "Invalid authentication token.",
      });
    }

    const payload = decoded as TokenPayload;

    const user = await prisma.user.findFirst({
      where: {
        id: payload.userId,
        restaurantId: payload.restaurantId,
        isActive: true,
      },
      select: {
        id: true,
        restaurantId: true,
        role: true,
      },
    });

    if (!user) {
      return res.status(401).json({
        message: "Account is inactive or no longer exists.",
      });
    }

    req.auth = {
      userId: user.id,
      restaurantId: user.restaurantId,
      role: user.role as UserRole,
    };

    return next();
  } catch (error) {
    if (
      error instanceof Error &&
      error.name !== "JsonWebTokenError" &&
      error.name !== "TokenExpiredError" &&
      error.name !== "NotBeforeError"
    ) {
      console.error("Authentication error:", error);

      return res.status(500).json({
        message: "Unable to authenticate request.",
      });
    }

    return res.status(401).json({
      message: "Invalid or expired authentication token.",
    });
  }
}

export function authorize(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return res.status(401).json({
        message: "Authentication required.",
      });
    }

    if (!allowedRoles.includes(req.auth.role)) {
      return res.status(403).json({
        message: "You do not have permission to perform this action.",
      });
    }

    return next();
  };
}
