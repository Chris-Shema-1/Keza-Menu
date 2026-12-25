import type { Request, Response } from "express";

import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/prisma.js";
import { buildReceipt } from "../receipt/receipt.service.js";
import { createGuestOrderSchema } from "./guest.validation.js";
import {
  emitToSession,
  emitToRestaurantStaff,
  emitToRestaurantRole,
} from "../../sockets/emitters.js";
import { recordAudit } from "../../utils/audit.js";
import { allocateOrderNumberWithRetry } from "../orders/order.lifecycle.js";
import { notifyRestaurantStaff } from "../notifications/notification.service.js";

export async function getGuestSession(req: Request, res: Response) {
  const { sessionId, restaurantId } = req.guest!;
  const receipt = await buildReceipt(sessionId, restaurantId);
  if (!receipt) return res.status(404).json({ message: "Session not found." });
  return res.json({ receipt });
}

export async function getGuestReceipt(req: Request, res: Response) {
  const { sessionId, restaurantId } = req.guest!;
  const receipt = await buildReceipt(sessionId, restaurantId);
  if (!receipt) return res.status(404).json({ message: "Receipt not available." });
  return res.json({ receipt });
}

/**
 * List menu items published for this restaurant. Public catalog.
 */
export async function getGuestMenu(req: Request, res: Response) {
  const { restaurantId } = req.guest!;

  const categories = await prisma.menuCategory.findMany({
    where: { restaurantId, isActive: true },
    select: {
      id: true,
      name: true,
      description: true,
      sortOrder: true,
      menuItems: {
        where: { isAvailable: true },
        select: {
          id: true,
          name: true,
          description: true,
          price: true,
          type: true,
          imageUrl: true,
        },
        orderBy: { name: "asc" },
      },
    },
    orderBy: { sortOrder: "asc" },
  });

  return res.json({
    categories: categories.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      sortOrder: c.sortOrder,
      items: c.menuItems.map((m) => ({
        id: m.id,
        name: m.name,
        description: m.description,
        price: new Prisma.Decimal(m.price).toFixed(2),
        type: m.type,
        imageUrl: m.imageUrl,
      })),
    })),
  });
}

/**
 * Submit an order. The guest ONLY names menuItemIds + quantities.
 * The backend pulls name + price from the DB and snapshots them onto OrderItem.
 */
export async function createGuestOrder(req: Request, res: Response) {
  const { sessionId, restaurantId } = req.guest!;

  const parsed = createGuestOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid order.",
      errors: parsed.error.flatten().fieldErrors,
    });
  }

  const { items, notes } = parsed.data;

  try {
    // Concurrent guest orders may read the same max orderNumber; the unique
    // constraint on (restaurantId, orderNumber) will reject one of them (P2002).
    // Retry a bounded number of times before giving up.
    const order = await allocateOrderNumberWithRetry(async (nextOrderNumber) =>
      prisma.$transaction(async (tx) => {
        const session = await tx.tableSession.findFirst({
          where: { id: sessionId, restaurantId, status: "OPEN" },
          select: { id: true },
        });
        if (!session) throw new Error("SESSION_CLOSED");

        const menuItemIds = Array.from(new Set(items.map((i) => i.menuItemId)));

        const menuItems = await tx.menuItem.findMany({
          where: {
            id: { in: menuItemIds },
            restaurantId,
            isAvailable: true,
          },
          select: {
            id: true,
            name: true,
            price: true,
            type: true,
          },
        });

        if (menuItems.length !== menuItemIds.length) {
          throw new Error("MENU_ITEM_UNAVAILABLE");
        }

        const menuIndex = new Map(menuItems.map((m) => [m.id, m]));

        const createdOrder = await tx.order.create({
          data: {
            restaurantId,
            sessionId,
            orderNumber: nextOrderNumber,
            source: "QR_CODE",
            status: "PENDING",
            notes: notes ?? null,
          },
          select: {
            id: true,
            orderNumber: true,
            status: true,
            createdAt: true,
          },
        });

        await tx.orderItem.createMany({
          data: items.map((line) => {
            const mi = menuIndex.get(line.menuItemId)!;
            return {
              restaurantId,
              orderId: createdOrder.id,
              menuItemId: mi.id,
              name: mi.name,
              quantity: line.quantity,
              unitPrice: mi.price,
              status: "PENDING" as const,
              notes: line.notes ?? null,
            };
          }),
        });

        const createdItems = await tx.orderItem.findMany({
          where: { orderId: createdOrder.id, restaurantId },
          select: {
            id: true,
            name: true,
            quantity: true,
            unitPrice: true,
            menuItemId: true,
          },
        });

        // Carry the type forward from the lookup so the post-tx emit can
        // decide whether to wake the kitchen room without a second query.
        const itemsWithType = createdItems.map((ci) => ({
          ...ci,
          type: menuIndex.get(ci.menuItemId)?.type ?? "OTHER",
        }));

        // If the session was marked PAID and a new order has just come in, flip it back
        // to PARTIALLY_PAID so the running outstanding is accurate. Payment history is
        // preserved; only the status field reflects the new balance.
        await tx.tableSession.updateMany({
          where: { id: sessionId, restaurantId, paymentStatus: "PAID" },
          data: { paymentStatus: "PARTIALLY_PAID", paidAt: null },
        });

        return { ...createdOrder, items: itemsWithType };
      }),
      restaurantId,
    );

    // Emit receipt refresh + order fan-out.
    const receipt = await buildReceipt(sessionId, restaurantId);
    emitToSession(sessionId, "receipt:updated", { receipt });
    emitToSession(sessionId, "order:created", { orderId: order.id, orderNumber: order.orderNumber });
    emitToRestaurantStaff(restaurantId, "order:new", {
      orderId: order.id,
      orderNumber: order.orderNumber,
      sessionId,
    });

    // Chef-only signal: kitchen queue is FOOD only, so only emit if any ordered
    // item routes to the kitchen. Fire-and-forget — the chef page also refetches
    // on connect/reconnect so a missed event does not drop a ticket.
    const kitchenItemCount = order.items.filter((i) =>
      (i as { type?: string }).type === "FOOD",
    ).length;
    if (kitchenItemCount > 0) {
      emitToRestaurantRole(restaurantId, "CHEF", "kitchen:item:new", {
        orderId: order.id,
        orderNumber: order.orderNumber,
        sessionId,
        itemCount: kitchenItemCount,
      });
    }

    // Persist operational notifications so a waiter (or chef) who was offline
    // when the order arrived still sees the unread badge on next login.
    const tableName = (order as { tableName?: string }).tableName ?? "";
    notifyRestaurantStaff(restaurantId, ["WAITER", "MANAGER"], {
      type: "NEW_ORDER",
      title: `New order #${order.orderNumber}`,
      message: tableName
        ? `${tableName} placed an order with ${order.items.length} item(s).`
        : `A new order with ${order.items.length} item(s) has arrived.`,
    }).catch((err) =>
      console.warn("notifyRestaurantStaff (waiters) failed:", err),
    );
    if (kitchenItemCount > 0) {
      notifyRestaurantStaff(restaurantId, ["CHEF"], {
        type: "NEW_ORDER",
        title: `New kitchen ticket #${order.orderNumber}`,
        message: `${kitchenItemCount} food item(s) waiting to be accepted.`,
      }).catch((err) =>
        console.warn("notifyRestaurantStaff (chefs) failed:", err),
      );
    }

    return res.status(201).json({
      message: "Order submitted.",
      order: {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        items: order.items.map((i) => ({
          id: i.id,
          name: i.name,
          quantity: i.quantity,
          unitPrice: new Prisma.Decimal(i.unitPrice).toFixed(2),
        })),
      },
      receipt,
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "SESSION_CLOSED") {
        return res.status(409).json({ message: "This table session is closed." });
      }
      if (error.message === "MENU_ITEM_UNAVAILABLE") {
        return res.status(400).json({
          message: "One or more items are unavailable.",
        });
      }
    }
    console.error("Guest order error:", error);
    return res.status(500).json({ message: "Unable to submit order." });
  }
}

/**
 * List orders for the current session (for the customer's own tracking).
 */
export async function getGuestOrders(req: Request, res: Response) {
  const { sessionId, restaurantId } = req.guest!;

  const orders = await prisma.order.findMany({
    where: { sessionId, restaurantId },
    select: {
      id: true,
      orderNumber: true,
      status: true,
      createdAt: true,
      items: {
        select: {
          id: true,
          name: true,
          quantity: true,
          unitPrice: true,
          status: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return res.json({
    orders: orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      status: o.status,
      createdAt: o.createdAt.toISOString(),
      items: o.items.map((i) => ({
        id: i.id,
        name: i.name,
        quantity: i.quantity,
        unitPrice: new Prisma.Decimal(i.unitPrice).toFixed(2),
        status: i.status,
      })),
    })),
  });
}

/**
 * Cancel an order the guest placed. Allowed only while every item on the order
 * is still PENDING — once a chef accepts any item, the order is locked and the
 * customer has to ask their waiter. Race-safe: the DB transaction only moves
 * items that are still PENDING, and refuses the whole operation if any slipped
 * past.
 */
export async function cancelGuestOrder(req: Request, res: Response) {
  const { sessionId, restaurantId } = req.guest!;
  const orderId = String(req.params.id);

  try {
    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id: orderId, sessionId, restaurantId },
        select: { id: true, status: true, orderNumber: true },
      });
      if (!order) return { kind: "NOT_FOUND" as const };
      if (order.status === "CANCELLED") return { kind: "ALREADY_CANCELLED" as const };
      if (order.status !== "PENDING") return { kind: "ORDER_IN_PROGRESS" as const };

      const total = await tx.orderItem.count({
        where: { orderId, restaurantId },
      });
      const updated = await tx.orderItem.updateMany({
        where: { orderId, restaurantId, status: "PENDING" },
        data: { status: "CANCELLED" },
      });
      if (updated.count !== total) {
        throw new Error("ITEM_IN_PROGRESS");
      }

      await tx.order.update({
        where: { id: orderId },
        data: { status: "CANCELLED" },
      });

      return { kind: "OK" as const, orderNumber: order.orderNumber };
    });

    if (result.kind === "NOT_FOUND") {
      return res.status(404).json({ message: "Order not found." });
    }
    if (result.kind === "ALREADY_CANCELLED") {
      return res.status(409).json({ message: "This order is already cancelled." });
    }
    if (result.kind === "ORDER_IN_PROGRESS") {
      return res.status(409).json({
        message:
          "Your order is already being handled by the kitchen or has been served. Ask your waiter.",
      });
    }

    await recordAudit({
      restaurantId,
      actorId: null,
      action: "ORDER_CANCELLED_BY_GUEST",
      entityType: "ORDER",
      entityId: orderId,
      details: { sessionId, orderNumber: result.orderNumber },
      ipAddress: req.ip ?? null,
    });

    const receipt = await buildReceipt(sessionId, restaurantId);
    emitToSession(sessionId, "receipt:updated", { receipt });
    emitToSession(sessionId, "order:cancelled", {
      orderId,
      orderNumber: result.orderNumber,
    });
    emitToRestaurantStaff(restaurantId, "order:cancelled", {
      orderId,
      orderNumber: result.orderNumber,
      sessionId,
    });

    return res.json({
      message: `Order #${result.orderNumber} cancelled.`,
      receipt,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "ITEM_IN_PROGRESS") {
      return res.status(409).json({
        message:
          "The kitchen just started on this order — cancellation is no longer possible. Ask your waiter.",
      });
    }
    console.error("Cancel guest order error:", error);
    return res.status(500).json({ message: "Unable to cancel order." });
  }
}

/**
 * Create a payment request. The customer never names an amount — backend
 * computes the outstanding balance and stores it on the request as a snapshot.
 * Duplicate-active-request prevention: if there's already an open request for
 * the session, we return it rather than making a second one.
 */
export async function createPaymentRequest(req: Request, res: Response) {
  const { sessionId, restaurantId, tableId } = req.guest!;

  try {
    const receipt = await buildReceipt(sessionId, restaurantId);
    if (!receipt) {
      return res.status(404).json({ message: "Receipt not available." });
    }

    if (receipt.session.status !== "OPEN") {
      return res.status(409).json({ message: "Session is closed." });
    }

    const outstanding = new Prisma.Decimal(receipt.outstanding);
    if (outstanding.lte(0)) {
      return res.status(400).json({
        message: "Nothing to pay. The receipt is fully settled.",
      });
    }

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.paymentRequest.findFirst({
        where: {
          sessionId,
          restaurantId,
          status: { in: ["PENDING", "ACKNOWLEDGED"] },
        },
      });
      if (existing) return { request: existing, created: false };

      const created = await tx.paymentRequest.create({
        data: {
          restaurantId,
          sessionId,
          tableId,
          amountDue: outstanding,
          status: "PENDING",
        },
      });
      return { request: created, created: true };
    });

    if (result.created) {
      // Persist + live-ping waiters and managers (chefs are out of scope for
      // front-of-house payments).
      notifyRestaurantStaff(restaurantId, ["WAITER", "MANAGER"], {
        type: "PAYMENT_REQUESTED",
        title: `Payment requested for ${receipt.table.name}`,
        message: `Outstanding ${receipt.outstanding} ${receipt.currency}`,
      }).catch((err) =>
        console.warn("notifyRestaurantStaff (payment request) failed:", err),
      );

      await recordAudit({
        restaurantId,
        actorId: null,
        action: "PAYMENT_REQUESTED",
        entityType: "PAYMENT_REQUEST",
        entityId: result.request.id,
        details: {
          sessionId,
          tableId,
          amountDue: outstanding.toFixed(2),
          currency: receipt.currency,
        },
        ipAddress: req.ip ?? null,
      });

      emitToRestaurantStaff(restaurantId, "payment:new-request", {
        requestId: result.request.id,
        sessionId,
        tableId,
        tableName: receipt.table.name,
        amountDue: outstanding.toFixed(2),
        currency: receipt.currency,
      });
      emitToSession(sessionId, "payment:requested", {
        requestId: result.request.id,
        amountDue: outstanding.toFixed(2),
      });
    }

    return res.status(result.created ? 201 : 200).json({
      request: {
        id: result.request.id,
        status: result.request.status,
        amountDue: new Prisma.Decimal(result.request.amountDue).toFixed(2),
        createdAt: result.request.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("Payment request error:", error);
    return res.status(500).json({ message: "Unable to request payment." });
  }
}
