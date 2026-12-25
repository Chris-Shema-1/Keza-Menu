/**
 * Waiter-side order service.
 *
 * Two lanes:
 *   - FOOD runs through the kitchen (chef endpoints). Waiter picks it up when
 *     READY and marks it DELIVERED.
 *   - DRINK (and OTHER) skip the kitchen. Waiter can ACCEPT it (optional —
 *     mostly a signal that someone is handling it) and mark it READY or
 *     DELIVERED. The chef queue never shows these.
 *
 * Every endpoint is scoped to the authenticated restaurant.
 */

import type { Request, Response } from "express";

import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/prisma.js";
import { recordAudit, getRequestIp } from "../../utils/audit.js";
import { emitToRestaurantStaff, emitToSession } from "../../sockets/emitters.js";
import { recomputeOrderStatus } from "./order.lifecycle.js";

interface IncomingOrderItem {
  id: string;
  name: string;
  quantity: number;
  notes: string | null;
  status: string;
  type: string;
  chefId: string | null;
  chefName: string | null;
  acceptedAt: string | null;
  readyAt: string | null;
  deliveredAt: string | null;
}

/**
 * Orders the waiter should see — restaurant-scoped, open sessions only.
 * Includes all items so the UI can sort them into New / Preparing / Ready /
 * Delivered on the client without a second roundtrip.
 */
export async function getIncomingOrders(req: Request, res: Response) {
  const { restaurantId } = req.auth!;
  const statusParam = typeof req.query.status === "string" ? req.query.status : undefined;

  const where: Prisma.OrderWhereInput = {
    restaurantId,
    session: { status: "OPEN" },
    ...(statusParam ? { status: statusParam as "PENDING" } : {}),
  };

  const orders = await prisma.order.findMany({
    where,
    select: {
      id: true,
      orderNumber: true,
      status: true,
      source: true,
      notes: true,
      acknowledgedAt: true,
      acknowledgedById: true,
      createdAt: true,
      sessionId: true,
      acknowledgedBy: { select: { id: true, name: true } },
      session: {
        select: {
          id: true,
          status: true,
          paymentStatus: true,
          table: { select: { id: true, name: true } },
        },
      },
      items: {
        select: {
          id: true,
          name: true,
          quantity: true,
          notes: true,
          status: true,
          acceptedAt: true,
          readyAt: true,
          deliveredAt: true,
          chefId: true,
          chef: { select: { name: true } },
          menuItem: { select: { type: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return res.json({
    orders: orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      status: o.status,
      source: o.source,
      notes: o.notes,
      acknowledgedAt: o.acknowledgedAt?.toISOString() ?? null,
      acknowledgedBy: o.acknowledgedBy?.name ?? null,
      createdAt: o.createdAt.toISOString(),
      sessionId: o.sessionId,
      tableId: o.session.table.id,
      tableName: o.session.table.name,
      sessionStatus: o.session.status,
      sessionPaymentStatus: o.session.paymentStatus,
      items: o.items.map((it): IncomingOrderItem => ({
        id: it.id,
        name: it.name,
        quantity: it.quantity,
        notes: it.notes,
        status: it.status,
        type: it.menuItem.type,
        chefId: it.chefId,
        chefName: it.chef?.name ?? null,
        acceptedAt: it.acceptedAt?.toISOString() ?? null,
        readyAt: it.readyAt?.toISOString() ?? null,
        deliveredAt: it.deliveredAt?.toISOString() ?? null,
      })),
    })),
  });
}

/**
 * Acknowledge an order (waiter/manager has eyes on it). Idempotent — once
 * acknowledged, repeat calls are a no-op and report the current state rather
 * than overwriting who acknowledged it.
 */
export async function acknowledgeOrder(req: Request, res: Response) {
  const { restaurantId, userId } = req.auth!;
  const id = String(req.params.id);

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const existing = await tx.order.findFirst({
        where: { id, restaurantId },
        select: { id: true, acknowledgedAt: true, acknowledgedById: true, orderNumber: true },
      });
      if (!existing) return { kind: "NOT_FOUND" as const };
      if (existing.acknowledgedAt) {
        return { kind: "ALREADY" as const, order: existing };
      }

      const now = new Date();
      await tx.order.update({
        where: { id },
        data: { acknowledgedAt: now, acknowledgedById: userId },
      });
      return { kind: "OK" as const, orderNumber: existing.orderNumber, when: now };
    });

    if (outcome.kind === "NOT_FOUND") {
      return res.status(404).json({ message: "Order not found." });
    }
    if (outcome.kind === "ALREADY") {
      return res.json({
        order: {
          id: outcome.order.id,
          acknowledgedAt: outcome.order.acknowledgedAt!.toISOString(),
          acknowledgedById: outcome.order.acknowledgedById,
          alreadyAcknowledged: true,
        },
      });
    }

    await recordAudit({
      restaurantId,
      actorId: userId,
      action: "ORDER_ACKNOWLEDGED",
      entityType: "ORDER",
      entityId: id,
      details: { orderNumber: outcome.orderNumber },
      ipAddress: getRequestIp(req),
    });
    emitToRestaurantStaff(restaurantId, "order:acknowledged", { orderId: id });

    return res.json({
      order: {
        id,
        acknowledgedAt: outcome.when.toISOString(),
        acknowledgedById: userId,
        alreadyAcknowledged: false,
      },
    });
  } catch (error) {
    console.error("Acknowledge order error:", error);
    return res.status(500).json({ message: "Unable to acknowledge order." });
  }
}

/**
 * Waiter-handled drink lifecycle: PENDING -> ACCEPTED -> READY -> DELIVERED.
 * Food items are rejected here (409). FOOD only moves through the kitchen.
 */
export async function acceptDrink(req: Request, res: Response) {
  return transitionDrink(req, res, {
    expected: "PENDING",
    next: "ACCEPTED",
    audit: "SERVICE_DRINK_ACCEPTED",
    emit: "ACCEPTED",
    setAcceptedAt: true,
  });
}

export async function readyDrink(req: Request, res: Response) {
  return transitionDrink(req, res, {
    expected: "ACCEPTED",
    next: "READY",
    audit: "SERVICE_DRINK_READY",
    emit: "READY",
    setReadyAt: true,
  });
}

interface DrinkTransition {
  expected: "PENDING" | "ACCEPTED";
  next: "ACCEPTED" | "READY";
  audit: string;
  emit: "ACCEPTED" | "READY";
  setAcceptedAt?: boolean;
  setReadyAt?: boolean;
}

async function transitionDrink(req: Request, res: Response, spec: DrinkTransition) {
  const { restaurantId, userId } = req.auth!;
  const id = String(req.params.id);

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const existing = await tx.orderItem.findFirst({
        where: { id, restaurantId },
        select: {
          id: true,
          status: true,
          orderId: true,
          menuItem: { select: { type: true } },
          order: { select: { sessionId: true, orderNumber: true, session: { select: { status: true } } } },
        },
      });
      if (!existing) return { kind: "NOT_FOUND" as const };
      if (existing.menuItem.type === "FOOD") return { kind: "IS_FOOD" as const };
      if (existing.order.session.status !== "OPEN") return { kind: "SESSION_CLOSED" as const };
      if (existing.status !== spec.expected) {
        return { kind: "BAD_STATE" as const, got: existing.status };
      }

      const data: Prisma.OrderItemUncheckedUpdateInput = { status: spec.next };
      if (spec.setAcceptedAt) data.acceptedAt = new Date();
      if (spec.setReadyAt) data.readyAt = new Date();

      await tx.orderItem.update({ where: { id }, data });
      await recomputeOrderStatus(tx, existing.orderId, restaurantId);

      const fresh = await tx.orderItem.findFirst({
        where: { id, restaurantId },
        select: {
          id: true,
          status: true,
          acceptedAt: true,
          readyAt: true,
          orderId: true,
          order: { select: { sessionId: true } },
        },
      });
      return { kind: "OK" as const, item: fresh! };
    });

    switch (outcome.kind) {
      case "NOT_FOUND":
        return res.status(404).json({ message: "Item not found." });
      case "IS_FOOD":
        return res.status(409).json({ message: "Food items are prepared by the kitchen, not service." });
      case "SESSION_CLOSED":
        return res.status(409).json({ message: "This table session is closed." });
      case "BAD_STATE":
        return res.status(409).json({ message: `Item cannot move from ${outcome.got} to ${spec.next}.` });
    }

    await recordAudit({
      restaurantId,
      actorId: userId,
      action: spec.audit,
      entityType: "ORDER_ITEM",
      entityId: outcome.item.id,
      ipAddress: getRequestIp(req),
    });
    emitToRestaurantStaff(restaurantId, `item:${spec.emit.toLowerCase()}`, {
      itemId: outcome.item.id,
      orderId: outcome.item.orderId,
    });
    emitToSession(outcome.item.order.sessionId, "item:status", {
      itemId: outcome.item.id,
      status: spec.emit,
    });

    return res.json({
      item: {
        id: outcome.item.id,
        status: outcome.item.status,
        acceptedAt: outcome.item.acceptedAt?.toISOString() ?? null,
        readyAt: outcome.item.readyAt?.toISOString() ?? null,
      },
    });
  } catch (error) {
    console.error(`Drink transition (${spec.next}) error:`, error);
    return res.status(500).json({ message: "Unable to update item." });
  }
}

/**
 * READY -> DELIVERED. Works for both food (chef-prepared) and drinks.
 * Any waiter or manager of the restaurant can deliver.
 */
export async function deliverItem(req: Request, res: Response) {
  const { restaurantId, userId } = req.auth!;
  const id = String(req.params.id);

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const existing = await tx.orderItem.findFirst({
        where: { id, restaurantId },
        select: {
          id: true,
          status: true,
          orderId: true,
          order: { select: { sessionId: true, orderNumber: true, session: { select: { status: true } } } },
        },
      });
      if (!existing) return { kind: "NOT_FOUND" as const };
      if (existing.order.session.status !== "OPEN") return { kind: "SESSION_CLOSED" as const };
      if (existing.status !== "READY") return { kind: "BAD_STATE" as const, got: existing.status };

      await tx.orderItem.update({
        where: { id },
        data: { status: "DELIVERED", deliveredAt: new Date() },
      });
      await recomputeOrderStatus(tx, existing.orderId, restaurantId);

      const fresh = await tx.orderItem.findFirst({
        where: { id, restaurantId },
        select: {
          id: true,
          status: true,
          deliveredAt: true,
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
      case "BAD_STATE":
        return res.status(409).json({ message: `Only READY items can be delivered (got ${outcome.got}).` });
    }

    await recordAudit({
      restaurantId,
      actorId: userId,
      action: "ITEM_DELIVERED",
      entityType: "ORDER_ITEM",
      entityId: outcome.item.id,
      details: { orderNumber: outcome.item.order.orderNumber },
      ipAddress: getRequestIp(req),
    });
    emitToRestaurantStaff(restaurantId, "item:delivered", {
      itemId: outcome.item.id,
      orderId: outcome.item.orderId,
    });
    emitToSession(outcome.item.order.sessionId, "item:status", {
      itemId: outcome.item.id,
      status: "DELIVERED",
    });

    return res.json({
      item: {
        id: outcome.item.id,
        status: outcome.item.status,
        deliveredAt: outcome.item.deliveredAt?.toISOString() ?? null,
      },
    });
  } catch (error) {
    console.error("Deliver item error:", error);
    return res.status(500).json({ message: "Unable to deliver item." });
  }
}
