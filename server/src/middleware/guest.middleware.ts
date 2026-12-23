import type { Request, Response, NextFunction } from "express";

import { prisma } from "../config/prisma.js";
import { verifyGuestToken, type GuestTokenClaims } from "../utils/guestToken.js";

declare global {
  namespace Express {
    interface Request {
      guest?: GuestTokenClaims;
    }
  }
}

export async function authenticateGuest(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const authorization = req.headers.authorization;

  if (!authorization?.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Guest access token required." });
  }

  const token = authorization.slice(7);

  try {
    const claims = verifyGuestToken(token);

    // Re-verify the session is still OPEN and belongs to the restaurant + table from the token.
    const session = await prisma.tableSession.findUnique({
      where: { id: claims.sessionId },
      select: {
        id: true,
        restaurantId: true,
        tableId: true,
        status: true,
        table: { select: { qrToken: true, isActive: true } },
      },
    });

    if (
      !session ||
      session.restaurantId !== claims.restaurantId ||
      session.tableId !== claims.tableId ||
      session.status !== "OPEN" ||
      !session.table ||
      session.table.qrToken !== claims.qrToken ||
      !session.table.isActive
    ) {
      return res.status(401).json({ message: "Guest session is no longer valid." });
    }

    req.guest = claims;
    return next();
  } catch (error) {
    if (
      error instanceof Error &&
      error.name !== "JsonWebTokenError" &&
      error.name !== "TokenExpiredError" &&
      error.name !== "NotBeforeError"
    ) {
      console.error("Guest authentication error:", error);
      return res.status(500).json({ message: "Unable to authenticate guest." });
    }

    return res.status(401).json({ message: "Invalid or expired guest token." });
  }
}
