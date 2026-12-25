import type { Request, Response } from "express";

import { prisma } from "../../config/prisma.js";

const MAX_PAGE = 50;

export async function listNotifications(req: Request, res: Response) {
  const { userId, restaurantId } = req.auth!;

  const rows = await prisma.notification.findMany({
    where: { userId, restaurantId },
    orderBy: { createdAt: "desc" },
    take: MAX_PAGE,
    select: {
      id: true,
      type: true,
      title: true,
      message: true,
      createdAt: true,
      readAt: true,
    },
  });

  return res.json({ notifications: rows });
}

export async function unreadCount(req: Request, res: Response) {
  const { userId, restaurantId } = req.auth!;

  const count = await prisma.notification.count({
    where: { userId, restaurantId, readAt: null },
  });

  return res.json({ unread: count });
}

export async function markRead(req: Request, res: Response) {
  const { userId, restaurantId } = req.auth!;
  const id = String(req.params.id ?? "");
  if (!id) return res.status(400).json({ message: "Missing notification id." });

  // updateMany scoped by userId + restaurantId so a waiter can never mark
  // another user's notification read by guessing its cuid.
  const result = await prisma.notification.updateMany({
    where: { id, userId, restaurantId, readAt: null },
    data: { readAt: new Date() },
  });

  if (result.count === 0) {
    const exists = await prisma.notification.findFirst({
      where: { id, userId, restaurantId },
      select: { id: true },
    });
    if (!exists) return res.status(404).json({ message: "Notification not found." });
    // Already read; return the current state rather than 409 — idempotent.
  }

  return res.json({ ok: true });
}

export async function markAllRead(req: Request, res: Response) {
  const { userId, restaurantId } = req.auth!;

  const result = await prisma.notification.updateMany({
    where: { userId, restaurantId, readAt: null },
    data: { readAt: new Date() },
  });

  return res.json({ marked: result.count });
}
