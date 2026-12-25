import type { Server as IOServer, Socket } from "socket.io";
import jwt, { type JwtPayload } from "jsonwebtoken";

import { prisma } from "../config/prisma.js";
import { verifyGuestToken, type GuestTokenClaims } from "../utils/guestToken.js";
import {
  registerIoInstance,
  restaurantRoleRoom,
  restaurantStaffRoom,
  sessionRoom,
  userRoom,
} from "./emitters.js";

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be configured with at least 32 characters.");
}

type StaffSocketAuth = {
  scope: "staff";
  userId: string;
  restaurantId: string;
  role: "MANAGER" | "WAITER" | "CHEF";
};

type GuestSocketAuth = {
  scope: "guest";
  claims: GuestTokenClaims;
};

type SocketAuth = StaffSocketAuth | GuestSocketAuth;

declare module "socket.io" {
  interface Socket {
    auth?: SocketAuth;
  }
}

export function installSocketAuth(io: IOServer) {
  registerIoInstance(io);

  io.use(async (socket, next) => {
    try {
      const authHeader = socket.handshake.auth?.token || socket.handshake.headers?.authorization;
      const rawToken =
        typeof authHeader === "string" && authHeader.startsWith("Bearer ")
          ? authHeader.slice(7)
          : typeof authHeader === "string"
            ? authHeader
            : null;

      const requestedScope =
        typeof socket.handshake.auth?.scope === "string"
          ? socket.handshake.auth.scope
          : "staff";

      if (!rawToken) return next(new Error("UNAUTHORIZED"));

      if (requestedScope === "guest") {
        const claims = verifyGuestToken(rawToken);
        const session = await prisma.tableSession.findUnique({
          where: { id: claims.sessionId },
          select: {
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
          return next(new Error("UNAUTHORIZED"));
        }

        socket.auth = { scope: "guest", claims };
        return next();
      }

      // Staff path: verify JWT, re-look up the user in DB.
      const decoded = jwt.verify(rawToken, JWT_SECRET!) as JwtPayload & {
        userId: string;
        restaurantId: string;
      };
      if (typeof decoded.userId !== "string" || typeof decoded.restaurantId !== "string") {
        return next(new Error("UNAUTHORIZED"));
      }
      const user = await prisma.user.findFirst({
        where: { id: decoded.userId, restaurantId: decoded.restaurantId, isActive: true },
        select: { id: true, restaurantId: true, role: true },
      });
      if (!user) return next(new Error("UNAUTHORIZED"));

      socket.auth = {
        scope: "staff",
        userId: user.id,
        restaurantId: user.restaurantId,
        role: user.role as "MANAGER" | "WAITER" | "CHEF",
      };
      return next();
    } catch {
      return next(new Error("UNAUTHORIZED"));
    }
  });

  io.on("connection", (socket: Socket) => {
    const auth = socket.auth;
    if (!auth) {
      socket.disconnect(true);
      return;
    }

    if (auth.scope === "guest") {
      // Guests can only see their own session.
      socket.join(sessionRoom(auth.claims.sessionId));
    } else {
      // Staff join the restaurant's staff room; waiters + managers also get
      // payment notifications targeted to staff; role rooms let us fan out
      // kitchen/waiter traffic distinctly later.
      socket.join(restaurantStaffRoom(auth.restaurantId));
      socket.join(restaurantRoleRoom(auth.restaurantId, auth.role));
      // user room powers per-user notifications and lets us force-disconnect
      // a single logged-out user without kicking a whole role room.
      socket.join(userRoom(auth.userId));
    }

    socket.on("disconnect", () => {});
  });
}
