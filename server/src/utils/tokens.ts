import crypto from "node:crypto";
import jwt, { type SignOptions } from "jsonwebtoken";

import type { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../config/prisma.js";

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be configured with at least 32 characters.");
}

export const ACCESS_TOKEN_EXPIRES_IN: SignOptions["expiresIn"] = "15m";
export const REFRESH_TOKEN_TTL_DAYS = 7;
export const REFRESH_COOKIE_NAME = "smartmenu_refresh";

type TokenUser = {
  id: string;
  restaurantId: string;
};

export function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function generateRawRefreshToken(): string {
  return crypto.randomBytes(48).toString("base64url");
}

export function createAccessToken(user: TokenUser): string {
  return jwt.sign(
    {
      userId: user.id,
      restaurantId: user.restaurantId,
    },
    JWT_SECRET!,
    { expiresIn: ACCESS_TOKEN_EXPIRES_IN }
  );
}

export async function issueRefreshToken(
  user: TokenUser,
  tx?: Prisma.TransactionClient
): Promise<{ raw: string; expiresAt: Date }> {
  const client = tx ?? prisma;
  const raw = generateRawRefreshToken();
  const tokenHash = hashToken(raw);
  const expiresAt = new Date(
    Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000
  );

  await client.refreshToken.create({
    data: {
      tokenHash,
      userId: user.id,
      restaurantId: user.restaurantId,
      expiresAt,
    },
  });

  return { raw, expiresAt };
}

export async function revokeAllUserRefreshTokens(
  userId: string,
  restaurantId: string,
  tx?: Prisma.TransactionClient
): Promise<number> {
  const client = tx ?? prisma;
  const { count } = await client.refreshToken.updateMany({
    where: { userId, restaurantId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return count;
}

export type RotateResult =
  | { status: "ok"; userId: string; restaurantId: string; raw: string; expiresAt: Date }
  | { status: "invalid" }
  | { status: "expired" }
  | { status: "reused"; userId: string; restaurantId: string };

export async function rotateRefreshToken(raw: string): Promise<RotateResult> {
  const tokenHash = hashToken(raw);

  const existing = await prisma.refreshToken.findUnique({
    where: { tokenHash },
  });

  if (!existing) return { status: "invalid" };

  if (existing.revokedAt) {
    await revokeAllUserRefreshTokens(existing.userId, existing.restaurantId);
    return {
      status: "reused",
      userId: existing.userId,
      restaurantId: existing.restaurantId,
    };
  }

  if (existing.expiresAt < new Date()) {
    return { status: "expired" };
  }

  const rotated = await prisma.$transaction(async (tx) => {
    await tx.refreshToken.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    });

    const next = await issueRefreshToken(
      { id: existing.userId, restaurantId: existing.restaurantId },
      tx
    );

    return next;
  });

  return {
    status: "ok",
    userId: existing.userId,
    restaurantId: existing.restaurantId,
    raw: rotated.raw,
    expiresAt: rotated.expiresAt,
  };
}

export async function revokeRefreshTokenByValue(raw: string): Promise<boolean> {
  const tokenHash = hashToken(raw);
  const { count } = await prisma.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return count > 0;
}
