/**
 * Chef kitchen workflow.
 *
 * Scope: FOOD items only. DRINK items follow the waiter-side service lane.
 *
 * Critical safety: the "accept" endpoint must be atomic. Multiple chefs can
 * see the same pending item on their queue; only one should win when they
 * both click Accept. We do that with a conditional UPDATE that filters on
 * `chefId IS NULL AND status = 'PENDING'`, so the DB — not the application —
 * picks the winner.
 */

import type { Request, Response } from "express";

import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/prisma.js";
import { recordAudit, getRequestIp } from "../../utils/audit.js";
import { emitToRestaurantStaff, emitToSession } from "../../sockets/emitters.js";
import { recomputeOrderStatus } from "./order.lifecycle.js";
import { notifyRestaurantStaff } from "../notifications/notification.service.js";

interface KitchenQueueItem {
  id: string;
  orderId: string;
  orderNumber: number;
  tableName: string;
  sessionId: string;
  name: string;
  quantity: number;
  notes: string | null;
  status: string;
  chefId: string | null;
  chefName: string | null;
  isMine: boolean;
  acceptedAt: string | null;
  createdAt: string;
}

/**
 * The kitchen queue. Includes:
 *   - every FOOD OrderItem in PENDING, ACCEPTED or PREPARING for this restaurant.
 *   - whose Order's session is still OPEN (closed sessions don't need cooking).
 *   - plus READY items the current chef already prepared, for context.
 *
 * DRINKs never appear here. CANCELLED and DELIVERED items never appear here.
 */
export async function getKitchenQueue(req: Request, res: Response) {
  const { restaurantId, userId } = req.auth!;

  const items = await prisma.orderItem.findMany({
    where: {
      restaurantId,
      status: { in: ["PENDING", "ACCEPTED", "PREPARING", "READY"] },
      menuItem: { type: "FOOD" },
      order: { session: { status: "OPEN" } },
    },
    select: {
      id: true,
      orderId: true,
      name: true,
      quantity: true,
      notes: true,
      status: true,
      chefId: true,
      acceptedAt: true,
      createdAt: true,
      chef: { select: { id: true, name: true } },
      order: {
        select: {
          orderNumber: true,
          sessionId: true,
          session: { select: { table: { select: { name: true } } } },
        },
      },
    },
    orderBy: [{ status: "asc" }, { createdAt: "asc" }],
  });

  const queue: KitchenQueueItem[] = items.map((it) => ({
    id: it.id,
    orderId: it.orderId,
    orderNumber: it.order.orderNumber,
    tableName: it.order.session.table.name,
    sessionId: it.order.sessionId,
    name: it.name,
    quantity: it.quantity,
    notes: it.notes,
    status: it.status,
    chefId: it.chefId,
    chefName: it.chef?.name ?? null,
    isMine: it.chefId === userId,
    acceptedAt: it.acceptedAt?.toISOString() ?? null,
    createdAt: it.createdAt.toISOString(),
  }));

  return res.json({ queue });
}

/**
 * Atomic accept. Only one chef can succeed. The conditional updateMany
 * filters on {chefId:null, status:'PENDING'} so if another chef wins the
 * race, we see updated.count === 0 and return 409.
 */
export async function acceptKitchenItem(req: Request, res: Response) {
  const { restaurantId, userId } = req.auth!;
  const id = String(req.params.id);

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      // Fast-fail with clear errors before firing the atomic write.
      const existing = await tx.orderItem.findFirst({
        where: { id, restaurantId },
        select: {
          id: true,
          status: true,
          chefId: true,
          orderId: true,
          menuItem: { select: { type: true } },
          order: { select: { sessionId: true, session: { select: { status: true } } } },
        },
      });
      if (!existing) return { kind: "NOT_FOUND" as const };
      if (existing.menuItem.type !== "FOOD") return { kind: "NOT_FOOD" as const };
      if (existing.order.session.status !== "OPEN") return { kind: "SESSION_CLOSED" as const };
      if (existing.status !== "PENDING") return { kind: "NOT_PENDING" as const };
      if (existing.chefId) return { kind: "ALREADY_TAKEN" as const };

      const now = new Date();
      const updated = await tx.orderItem.updateMany({
        where: { id, restaurantId, status: "PENDING", chefId: null },
        data: { status: "ACCEPTED", chefId: userId, acceptedAt: now },
      });
      if (updated.count === 0) return { kind: "ALREADY_TAKEN" as const };

      await recomputeOrderStatus(tx, existing.orderId, restaurantId);

      const fresh = await tx.orderItem.findFirst({
        where: { id, restaurantId },
        select: {
          id: true,
          orderId: true,
          status: true,
          acceptedAt: true,
          order: { select: { sessionId: true, orderNumber: true } },
        },
      });
      return { kind: "OK" as const, item: fresh! };
    });

    switch (outcome.kind) {
      case "NOT_FOUND":
        return res.status(404).json({ message: "Item not found." });
      case "NOT_FOOD":
        return res.status(409).json({ message: "Only food items are prepared in the kitchen." });
      case "SESSION_CLOSED":
        return res.status(409).json({ message: "This table session is closed." });
      case "NOT_PENDING":
        return res.status(409).json({ message: "This item is no longer pending." });
      case "ALREADY_TAKEN":
        return res.status(409).json({ message: "Another chef just accepted this item." });
    }

    await recordAudit({
      restaurantId,
      actorId: userId,
      action: "KITCHEN_ITEM_ACCEPTED",
      entityType: "ORDER_ITEM",
      entityId: outcome.item.id,
      details: { orderId: outcome.item.orderId, orderNumber: outcome.item.order.orderNumber },
      ipAddress: getRequestIp(req),
    });

    emitToRestaurantStaff(restaurantId, "item:accepted", {
      itemId: outcome.item.id,
      orderId: outcome.item.orderId,
      chefId: userId,
    });
    emitToSession(outcome.item.order.sessionId, "item:status", {
      itemId: outcome.item.id,
      status: "ACCEPTED",
    });

    return res.json({
      item: {
        id: outcome.item.id,
        status: outcome.item.status,
        acceptedAt: outcome.item.acceptedAt?.toISOString() ?? null,
      },
    });
  } catch (error) {
    console.error("Accept kitchen item error:", error);
    return res.status(500).json({ message: "Unable to accept item." });
  }
}

/**
 * ACCEPTED -> PREPARING. Assigned chef only.
 */
export async function startPreparingItem(req: Request, res: Response) {
  return transitionOwnedItem(req, res, {
    expected: "ACCEPTED",
    next: "PREPARING",
    audit: "KITCHEN_ITEM_STARTED",
    emitStatus: "PREPARING",
  });
}

/**
 * PREPARING -> READY. Assigned chef only. Sets readyAt.
 */
export async function markItemReady(req: Request, res: Response) {
  return transitionOwnedItem(req, res, {
    expected: "PREPARING",
    next: "READY",
    audit: "KITCHEN_ITEM_READY",
    emitStatus: "READY",
    setReadyAt: true,
  });
}

interface OwnedTransition {
  expected: "ACCEPTED" | "PREPARING";
  next: "PREPARING" | "READY";
  audit: string;
  emitStatus: "PREPARING" | "READY";
  setReadyAt?: boolean;
}

async function transitionOwnedItem(
  req: Request,
  res: Response,
  spec: OwnedTransition,
) {
  const { restaurantId, userId, role } = req.auth!;
  const id = String(req.params.id);

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const existing = await tx.orderItem.findFirst({
        where: { id, restaurantId },
        select: {
          id: true,
          status: true,
          chefId: true,
          orderId: true,
          order: { select: { sessionId: true, orderNumber: true, session: { select: { status: true } } } },
        },
      });
      if (!existing) return { kind: "NOT_FOUND" as const };
      if (existing.order.session.status !== "OPEN") return { kind: "SESSION_CLOSED" as const };
      // Managers can intervene on any item; chefs only on their own.
      if (role !== "MANAGER" && existing.chefId !== userId) {
        return { kind: "NOT_ASSIGNED" as const };
      }
      if (existing.status !== spec.expected) return { kind: "BAD_STATE" as const, got: existing.status };

      const data: Prisma.OrderItemUncheckedUpdateInput = { status: spec.next };
      if (spec.setReadyAt) data.readyAt = new Date();

      await tx.orderItem.update({
        where: { id },
        data,
      });
      await recomputeOrderStatus(tx, existing.orderId, restaurantId);

      const fresh = await tx.orderItem.findFirst({
        where: { id, restaurantId },
        select: {
          id: true,
          status: true,
          acceptedAt: true,
          readyAt: true,
          orderId: true,
          order: { select: { sessionId: true, orderNumber: true } },
        },
      });
      return { kind: "OK" as const, item: fresh! };
    });

    switch (outcome.kind) {
      case "NOT_FOUND":
        return res.status(404).json({ message: "Item not found." });
      case "SESSION_CLOSED":
        return res.status(409).json({ message: "This table session is closed." });
      case "NOT_ASSIGNED":
        return res.status(403).json({ message: "Only the assigned chef can do this." });
      case "BAD_STATE":
        return res.status(409).json({
          message: `Item cannot move from ${outcome.got} to ${spec.next}.`,
        });
    }

    await recordAudit({
      restaurantId,
      actorId: userId,
      action: spec.audit,
      entityType: "ORDER_ITEM",
      entityId: outcome.item.id,
      details: { orderNumber: outcome.item.order.orderNumber },
      ipAddress: getRequestIp(req),
    });

    emitToRestaurantStaff(restaurantId, `item:${spec.emitStatus.toLowerCase()}`, {
      itemId: outcome.item.id,
      orderId: outcome.item.orderId,
    });
    emitToSession(outcome.item.order.sessionId, "item:status", {
      itemId: outcome.item.id,
      status: spec.emitStatus,
    });

    // When a kitchen item becomes READY, ping waiters. Only READY triggers
    // this — PREPARING is not actionable for front-of-house.
    if (spec.emitStatus === "READY") {
      notifyRestaurantStaff(restaurantId, ["WAITER", "MANAGER"], {
        type: "ITEM_READY",
        title: `Food ready · order #${outcome.item.order.orderNumber}`,
        message: `A kitchen item is ready for delivery.`,
      }).catch((err) =>
        console.warn("notifyRestaurantStaff (item ready) failed:", err),
      );
    }

    return res.json({
      item: {
        id: outcome.item.id,
        status: outcome.item.status,
        acceptedAt: outcome.item.acceptedAt?.toISOString() ?? null,
        readyAt: outcome.item.readyAt?.toISOString() ?? null,
      },
    });
  } catch (error) {
    console.error(`Kitchen transition (${spec.next}) error:`, error);
    return res.status(500).json({ message: "Unable to update item." });
  }
}
