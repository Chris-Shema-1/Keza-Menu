import type { Request, Response, NextFunction } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be configured with at least 32 characters.");
}

type AuthPayload = JwtPayload & {
  userId: string;
  restaurantId: string;
  role: "MANAGER" | "WAITER" | "CHEF";
};

export function authenticate(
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
    const decoded = jwt.verify(token, JWT_SECRET!) as AuthPayload;

    if (
      typeof decoded.userId !== "string" ||
      typeof decoded.restaurantId !== "string" ||
      !["MANAGER", "WAITER", "CHEF"].includes(decoded.role)
    ) {
      return res.status(401).json({
        message: "Invalid authentication token.",
      });
    }

    req.auth = {
      userId: decoded.userId,
      restaurantId: decoded.restaurantId,
      role: decoded.role,
    };

    next();
  } catch {
    return res.status(401).json({
      message: "Invalid or expired authentication token.",
    });
  }
}

export function authorize(...allowedRoles: AuthPayload["role"][]) {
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

    next();
  };
}
