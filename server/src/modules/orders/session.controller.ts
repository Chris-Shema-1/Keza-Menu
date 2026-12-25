/**
 * Table-session management.
 *
 * Closure policy:
 *   - Every non-cancelled item must be DELIVERED. PENDING / ACCEPTED /
 *     PREPARING / READY items block closure (409).
 *   - Payment is a separate financial concern. The default behaviour refuses
 *     closure while there's an unpaid balance; `?force=1` lets an authorised
 *     user close over a dispute or comp and is explicitly audited.
 *   - Closure never mutates receipts, payments or historical order data.
 */

import type { Request, Response } from "express";

import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/prisma.js";
import { recordAudit, getRequestIp } from "../../utils/audit.js";
import { emitToRestaurantStaff, emitToSession } from "../../sockets/emitters.js";
import { buildReceipt } from "../receipt/receipt.service.js";

interface OpenSessionSummary {
  id: string;
  tableId: string;
  tableName: string;
  openedAt: string;
  orderCount: number;
  itemCount: number;
  outstandingItemCount: number;
  paymentStatus: string;
  subtotal: string;
  totalPaid: string;
  outstanding: string;
}

export async function listOpenSessions(req: Request, res: Response) {
  const { restaurantId } = req.auth!;

  const sessions = await prisma.tableSession.findMany({
    where: { restaurantId, status: "OPEN" },
    select: {
      id: true,
      tableId: true,
      openedAt: true,
      paymentStatus: true,
      table: { select: { name: true } },
      orders: {
        select: {
          id: true,
          items: { select: { status: true, quantity: true, unitPrice: true } },
        },
      },
      payments: { select: { amount: true } },
    },
    orderBy: { openedAt: "asc" },
  });

  const summaries: OpenSessionSummary[] = sessions.map((s) => {
    let itemCount = 0;
    let outstandingItemCount = 0;
    let subtotal = new Prisma.Decimal(0);
    for (const order of s.orders) {
      for (const it of order.items) {
        if (it.status === "CANCELLED") continue;
        itemCount += 1;
        subtotal = subtotal.add(new Prisma.Decimal(it.unitPrice).mul(it.quantity));
        if (it.status !== "DELIVERED") outstandingItemCount += 1;
      }
    }
    let totalPaid = new Prisma.Decimal(0);
    for (const p of s.payments) totalPaid = totalPaid.add(new Prisma.Decimal(p.amount));
    const outstanding = subtotal.sub(totalPaid);
    const clampedOutstanding = outstanding.lt(0) ? new Prisma.Decimal(0) : outstanding;
    return {
      id: s.id,
      tableId: s.tableId,
      tableName: s.table.name,
      openedAt: s.openedAt.toISOString(),
      orderCount: s.orders.length,
      itemCount,
      outstandingItemCount,
      paymentStatus: s.paymentStatus,
      subtotal: subtotal.toFixed(2),
      totalPaid: totalPaid.toFixed(2),
      outstanding: clampedOutstanding.toFixed(2),
    };
  });

  return res.json({ sessions: summaries });
}

/**
 * Close an open session. Blocks closure if any non-cancelled item is still
 * outstanding (PENDING/ACCEPTED/PREPARING/READY). Forces through the paid
 * check only if `?force=1` is set, and audits the force.
 */
export async function closeSession(req: Request, res: Response) {
  const { restaurantId, userId, role } = req.auth!;
  const id = String(req.params.id);
  const force = req.query.force === "1" || req.query.force === "true";

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const session = await tx.tableSession.findFirst({
        where: { id, restaurantId },
        select: {
          id: true,
          status: true,
          paymentStatus: true,
          orders: {
            select: {
              id: true,
              items: { select: { status: true, quantity: true, unitPrice: true } },
            },
          },
          payments: { select: { amount: true } },
        },
      });
      if (!session) return { kind: "NOT_FOUND" as const };
      if (session.status !== "OPEN") return { kind: "ALREADY_CLOSED" as const };

      const outstanding = session.orders.flatMap((o) => o.items).filter(
        (it) =>
          it.status === "PENDING" ||
          it.status === "ACCEPTED" ||
          it.status === "PREPARING" ||
          it.status === "READY",
      );
      if (outstanding.length > 0) {
        return { kind: "OUTSTANDING_ITEMS" as const, count: outstanding.length };
      }

      let subtotal = new Prisma.Decimal(0);
      for (const order of session.orders) {
        for (const it of order.items) {
          if (it.status === "CANCELLED") continue;
          subtotal = subtotal.add(new Prisma.Decimal(it.unitPrice).mul(it.quantity));
        }
      }
      let totalPaid = new Prisma.Decimal(0);
      for (const p of session.payments) totalPaid = totalPaid.add(new Prisma.Decimal(p.amount));
      const unpaid = subtotal.sub(totalPaid).gt(0);

      if (unpaid && !force) {
        return {
          kind: "UNPAID_BALANCE" as const,
          outstanding: subtotal.sub(totalPaid).toFixed(2),
        };
      }

      const now = new Date();
      await tx.tableSession.update({
        where: { id },
        data: { status: "CLOSED", closedAt: now },
      });
      return { kind: "OK" as const, closedAt: now, forcedUnpaid: unpaid };
    });

    switch (outcome.kind) {
      case "NOT_FOUND":
        return res.status(404).json({ message: "Session not found." });
      case "ALREADY_CLOSED":
        return res.status(409).json({ message: "Session is already closed." });
      case "OUTSTANDING_ITEMS":
        return res.status(409).json({
          message: `Cannot close — ${outcome.count} item(s) still outstanding. Deliver or cancel them first.`,
        });
      case "UNPAID_BALANCE":
        return res.status(409).json({
          message: `Receipt has an unpaid balance of ${outcome.outstanding}. Settle it, or re-send with ?force=1 if closing without payment is intentional.`,
          outstanding: outcome.outstanding,
        });
    }

    await recordAudit({
      restaurantId,
      actorId: userId,
      action: outcome.forcedUnpaid ? "SESSION_CLOSED_UNPAID" : "SESSION_CLOSED",
      entityType: "TABLE_SESSION",
      entityId: id,
      details: { role, forced: outcome.forcedUnpaid },
      ipAddress: getRequestIp(req),
    });

    const receipt = await buildReceipt(id, restaurantId);
    emitToRestaurantStaff(restaurantId, "session:closed", { sessionId: id });
    emitToSession(id, "session:closed", { receipt });

    return res.json({
      session: {
        id,
        status: "CLOSED",
        closedAt: outcome.closedAt.toISOString(),
        forcedUnpaid: outcome.forcedUnpaid,
      },
      receipt,
    });
  } catch (error) {
    console.error("Close session error:", error);
    return res.status(500).json({ message: "Unable to close session." });
  }
}
