import type { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../config/prisma.js";
import type { Request } from "express";

type AuditParams = {
  restaurantId: string;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
  tx?: Prisma.TransactionClient;
};

export async function recordAudit(params: AuditParams): Promise<void> {
  const client = params.tx ?? prisma;

  await client.auditLog.create({
    data: {
      restaurantId: params.restaurantId,
      actorId: params.actorId ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId ?? null,
      details: (params.details ?? undefined) as Prisma.InputJsonValue | undefined,
      ipAddress: params.ipAddress ?? null,
    },
  });
}

export function getRequestIp(req: Request): string | null {
  const forwarded = req.headers["x-forwarded-for"];
  const forwardedIp =
    typeof forwarded === "string"
      ? forwarded.split(",")[0]?.trim()
      : Array.isArray(forwarded)
        ? forwarded[0]
        : undefined;

  return forwardedIp || req.ip || req.socket?.remoteAddress || null;
}
