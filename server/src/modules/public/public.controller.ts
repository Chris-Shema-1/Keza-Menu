import type { Request, Response } from "express";

import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/prisma.js";
import { signGuestToken } from "../../utils/guestToken.js";

function isValidSlug(raw: unknown): raw is string {
  return typeof raw === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(raw);
}

export async function getPublicRestaurant(req: Request, res: Response) {
  const slug = String(req.params.slug ?? "").toLowerCase();

  if (!isValidSlug(slug)) {
    return res.status(404).json({ message: "Restaurant not found." });
  }

  try {
    const restaurant = await prisma.restaurant.findUnique({
      where: { slug },
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        logoUrl: true,
        currency: true,
        address: true,
        isActive: true,
      },
    });

    if (!restaurant || !restaurant.isActive) {
      return res.status(404).json({ message: "Restaurant not found." });
    }

    const { isActive: _isActive, ...dto } = restaurant;
    return res.json({ restaurant: dto });
  } catch (error) {
    console.error("Public restaurant lookup error:", error);
    return res.status(500).json({ message: "Unable to load restaurant." });
  }
}

/**
 * QR access: resolve table by (slug, qrToken), find-or-create the open session,
 * mint a guest token scoped to that session. Safe under concurrent scans thanks
 * to the partial unique index on TableSession(tableId) WHERE status='OPEN'.
 */
export async function accessTableByQr(req: Request, res: Response) {
  const slug = String(req.params.slug ?? "").toLowerCase();
  const qrToken = String(req.params.qrToken ?? "");

  if (!isValidSlug(slug) || qrToken.length < 16 || qrToken.length > 128) {
    return res.status(404).json({ message: "Table not found." });
  }

  try {
    const restaurant = await prisma.restaurant.findUnique({
      where: { slug },
      select: { id: true, name: true, slug: true, logoUrl: true, currency: true, isActive: true },
    });

    if (!restaurant || !restaurant.isActive) {
      return res.status(404).json({ message: "Table not found." });
    }
    // Drop isActive from the response so it leaks no platform-admin state.
    const restaurantDto = {
      id: restaurant.id, name: restaurant.name, slug: restaurant.slug,
      logoUrl: restaurant.logoUrl, currency: restaurant.currency,
    };

    const table = await prisma.diningTable.findUnique({
      where: { qrToken },
      select: { id: true, name: true, restaurantId: true, isActive: true },
    });

    if (!table || table.restaurantId !== restaurant.id || !table.isActive) {
      return res.status(404).json({ message: "Table not found." });
    }

    // Transaction: look for an open session; create one if none. If two concurrent
    // scans race, the partial unique index rejects the second insert and we re-read.
    const session = await prisma.$transaction(async (tx) => {
      const existing = await tx.tableSession.findFirst({
        where: {
          tableId: table.id,
          restaurantId: restaurant.id,
          status: "OPEN",
        },
        select: { id: true, restaurantId: true, tableId: true, openedAt: true },
      });

      if (existing) return existing;

      try {
        return await tx.tableSession.create({
          data: {
            restaurantId: restaurant.id,
            tableId: table.id,
            status: "OPEN",
          },
          select: { id: true, restaurantId: true, tableId: true, openedAt: true },
        });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          const created = await tx.tableSession.findFirst({
            where: {
              tableId: table.id,
              restaurantId: restaurant.id,
              status: "OPEN",
            },
            select: { id: true, restaurantId: true, tableId: true, openedAt: true },
          });
          if (created) return created;
        }
        throw error;
      }
    });

    const guestToken = signGuestToken({
      scope: "guest",
      sessionId: session.id,
      restaurantId: restaurant.id,
      tableId: table.id,
      qrToken,
    });

    return res.json({
      guestToken,
      session: {
        id: session.id,
        openedAt: session.openedAt,
      },
      table: {
        id: table.id,
        name: table.name,
      },
      restaurant: restaurantDto,
    });
  } catch (error) {
    console.error("QR access error:", error);
    return res.status(500).json({ message: "Unable to open table session." });
  }
}
