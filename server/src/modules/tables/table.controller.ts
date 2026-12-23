import crypto from "node:crypto";
import type { Request, Response } from "express";

import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/prisma.js";
import { recordAudit, getRequestIp } from "../../utils/audit.js";
import {
  createTableSchema,
  updateTableSchema,
} from "./table.validation.js";

function newQrToken() {
  return crypto.randomBytes(24).toString("base64url");
}

function tableDto(t: {
  id: string;
  name: string;
  qrToken: string;
  isActive: boolean;
  createdAt: Date;
  restaurant: { slug: string };
  sessions?: Array<{ id: string; status: string }>;
}) {
  const openSession = t.sessions?.find((s) => s.status === "OPEN");
  return {
    id: t.id,
    name: t.name,
    qrToken: t.qrToken,
    isActive: t.isActive,
    createdAt: t.createdAt.toISOString(),
    customerPath: `/r/${t.restaurant.slug}/t/${t.qrToken}`,
    hasOpenSession: !!openSession,
    openSessionId: openSession?.id ?? null,
  };
}

export async function listTables(req: Request, res: Response) {
  const { restaurantId } = req.auth!;
  try {
    const tables = await prisma.diningTable.findMany({
      where: { restaurantId },
      select: {
        id: true,
        name: true,
        qrToken: true,
        isActive: true,
        createdAt: true,
        restaurant: { select: { slug: true } },
        sessions: {
          where: { status: "OPEN" },
          select: { id: true, status: true },
        },
      },
      orderBy: { name: "asc" },
    });
    return res.json({ tables: tables.map(tableDto) });
  } catch (error) {
    console.error("List tables error:", error);
    return res.status(500).json({ message: "Unable to list tables." });
  }
}

export async function getTable(req: Request, res: Response) {
  const { restaurantId } = req.auth!;
  const id = String(req.params.id);
  try {
    const t = await prisma.diningTable.findFirst({
      where: { id, restaurantId },
      select: {
        id: true,
        name: true,
        qrToken: true,
        isActive: true,
        createdAt: true,
        restaurant: { select: { slug: true } },
        sessions: {
          where: { status: "OPEN" },
          select: { id: true, status: true },
        },
      },
    });
    if (!t) return res.status(404).json({ message: "Table not found." });
    return res.json({ table: tableDto(t) });
  } catch (error) {
    console.error("Get table error:", error);
    return res.status(500).json({ message: "Unable to load table." });
  }
}

export async function createTable(req: Request, res: Response) {
  const parsed = createTableSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid table.",
      errors: parsed.error.flatten().fieldErrors,
    });
  }
  const { restaurantId, userId } = req.auth!;

  try {
    const qrToken = newQrToken();
    const created = await prisma.$transaction(async (tx) => {
      const t = await tx.diningTable.create({
        data: {
          restaurantId,
          name: parsed.data.name,
          qrToken,
          isActive: parsed.data.isActive ?? true,
        },
        select: {
          id: true,
          name: true,
          qrToken: true,
          isActive: true,
          createdAt: true,
          restaurant: { select: { slug: true } },
        },
      });
      await recordAudit({
        restaurantId,
        actorId: userId,
        action: "TABLE_CREATED",
        entityType: "DINING_TABLE",
        entityId: t.id,
        details: { name: t.name },
        ipAddress: getRequestIp(req),
        tx,
      });
      return t;
    });
    return res.status(201).json({
      message: "Table created.",
      table: tableDto({ ...created, sessions: [] }),
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return res
        .status(409)
        .json({ message: "A table with this name already exists." });
    }
    console.error("Create table error:", error);
    return res.status(500).json({ message: "Unable to create table." });
  }
}

export async function updateTable(req: Request, res: Response) {
  const parsed = updateTableSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid update.",
      errors: parsed.error.flatten().fieldErrors,
    });
  }
  const { restaurantId, userId } = req.auth!;
  const id = String(req.params.id);

  try {
    const existing = await prisma.diningTable.findFirst({
      where: { id, restaurantId },
      select: { id: true, isActive: true },
    });
    if (!existing) return res.status(404).json({ message: "Table not found." });

    const updated = await prisma.$transaction(async (tx) => {
      const t = await tx.diningTable.update({
        where: { id },
        data: {
          ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
          ...(parsed.data.isActive !== undefined
            ? { isActive: parsed.data.isActive }
            : {}),
        },
        select: {
          id: true,
          name: true,
          qrToken: true,
          isActive: true,
          createdAt: true,
          restaurant: { select: { slug: true } },
          sessions: {
            where: { status: "OPEN" },
            select: { id: true, status: true },
          },
        },
      });
      await recordAudit({
        restaurantId,
        actorId: userId,
        action: "TABLE_UPDATED",
        entityType: "DINING_TABLE",
        entityId: id,
        details: parsed.data as Record<string, unknown>,
        ipAddress: getRequestIp(req),
        tx,
      });
      return t;
    });
    return res.json({ message: "Table updated.", table: tableDto(updated) });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return res
        .status(409)
        .json({ message: "A table with this name already exists." });
    }
    console.error("Update table error:", error);
    return res.status(500).json({ message: "Unable to update table." });
  }
}

export async function deleteTable(req: Request, res: Response) {
  const { restaurantId, userId } = req.auth!;
  const id = String(req.params.id);

  try {
    const existing = await prisma.diningTable.findFirst({
      where: { id, restaurantId },
      select: { id: true, name: true, _count: { select: { sessions: true } } },
    });
    if (!existing) return res.status(404).json({ message: "Table not found." });

    if (existing._count.sessions > 0) {
      return res.status(409).json({
        message:
          "This table has historical sessions and cannot be deleted. Deactivate it instead to retire it from service while preserving past orders.",
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.diningTable.delete({ where: { id } });
      await recordAudit({
        restaurantId,
        actorId: userId,
        action: "TABLE_DELETED",
        entityType: "DINING_TABLE",
        entityId: id,
        details: { name: existing.name },
        ipAddress: getRequestIp(req),
        tx,
      });
    });

    return res.json({ message: "Table deleted." });
  } catch (error) {
    console.error("Delete table error:", error);
    return res.status(500).json({ message: "Unable to delete table." });
  }
}

export async function regenerateQr(req: Request, res: Response) {
  const { restaurantId, userId } = req.auth!;
  const id = String(req.params.id);

  try {
    const existing = await prisma.diningTable.findFirst({
      where: { id, restaurantId },
      select: { id: true },
    });
    if (!existing) return res.status(404).json({ message: "Table not found." });

    const qrToken = newQrToken();
    const updated = await prisma.$transaction(async (tx) => {
      const t = await tx.diningTable.update({
        where: { id },
        data: { qrToken },
        select: {
          id: true,
          name: true,
          qrToken: true,
          isActive: true,
          createdAt: true,
          restaurant: { select: { slug: true } },
          sessions: {
            where: { status: "OPEN" },
            select: { id: true, status: true },
          },
        },
      });
      await recordAudit({
        restaurantId,
        actorId: userId,
        action: "TABLE_QR_REGENERATED",
        entityType: "DINING_TABLE",
        entityId: id,
        details: null as unknown as undefined,
        ipAddress: getRequestIp(req),
        tx,
      });
      return t;
    });

    return res.json({
      message: "QR code regenerated. Previously printed QR codes will no longer work.",
      table: tableDto(updated),
    });
  } catch (error) {
    console.error("Regenerate QR error:", error);
    return res.status(500).json({ message: "Unable to regenerate QR code." });
  }
}
