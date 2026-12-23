import type { Request, Response } from "express";

import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/prisma.js";
import { buildReceipt } from "../receipt/receipt.service.js";
import { recordAudit, getRequestIp } from "../../utils/audit.js";
import { emitToSession, emitToRestaurantStaff } from "../../sockets/emitters.js";
import { confirmPaymentSchema } from "./payment.validation.js";

/**
 * List the restaurant's payment requests. Scoped to req.auth.restaurantId.
 */
export async function listPaymentRequests(req: Request, res: Response) {
  const { restaurantId } = req.auth!;
  const statusParam = typeof req.query.status === "string" ? req.query.status : undefined;

  const allowed = ["PENDING", "ACKNOWLEDGED", "FULFILLED", "CANCELLED"] as const;
  const filterStatus = allowed.includes(statusParam as (typeof allowed)[number])
    ? (statusParam as (typeof allowed)[number])
    : undefined;

  const requests = await prisma.paymentRequest.findMany({
    where: {
      restaurantId,
      ...(filterStatus ? { status: filterStatus } : {}),
    },
    select: {
      id: true,
      sessionId: true,
      tableId: true,
      amountDue: true,
      status: true,
      acknowledgedAt: true,
      acknowledgedById: true,
      fulfilledAt: true,
      cancelledAt: true,
      createdAt: true,
      session: {
        select: {
          id: true,
          status: true,
          paymentStatus: true,
          table: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return res.json({
    requests: requests.map((r) => ({
      id: r.id,
      sessionId: r.sessionId,
      tableId: r.tableId,
      tableName: r.session.table.name,
      sessionStatus: r.session.status,
      sessionPaymentStatus: r.session.paymentStatus,
      amountDue: new Prisma.Decimal(r.amountDue).toFixed(2),
      status: r.status,
      acknowledgedAt: r.acknowledgedAt?.toISOString() ?? null,
      fulfilledAt: r.fulfilledAt?.toISOString() ?? null,
      cancelledAt: r.cancelledAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    })),
  });
}

/**
 * Return a single payment request + receipt, for the waiter confirmation screen.
 */
export async function getPaymentRequest(req: Request, res: Response) {
  const { restaurantId } = req.auth!;
  const id = String(req.params.id);

  const request = await prisma.paymentRequest.findFirst({
    where: { id, restaurantId },
    include: {
      session: { select: { table: { select: { name: true } } } },
    },
  });

  if (!request) {
    return res.status(404).json({ message: "Payment request not found." });
  }

  const receipt = await buildReceipt(request.sessionId, restaurantId);
  if (!receipt) return res.status(404).json({ message: "Receipt not found." });

  return res.json({
    request: {
      id: request.id,
      sessionId: request.sessionId,
      tableId: request.tableId,
      tableName: request.session.table.name,
      amountDue: new Prisma.Decimal(request.amountDue).toFixed(2),
      status: request.status,
      acknowledgedAt: request.acknowledgedAt?.toISOString() ?? null,
      fulfilledAt: request.fulfilledAt?.toISOString() ?? null,
      cancelledAt: request.cancelledAt?.toISOString() ?? null,
      createdAt: request.createdAt.toISOString(),
    },
    receipt,
  });
}

/**
 * Waiter marks a request as being handled (PENDING -> ACKNOWLEDGED).
 */
export async function acknowledgePaymentRequest(req: Request, res: Response) {
  const { restaurantId, userId } = req.auth!;
  const id = String(req.params.id);

  try {
    const updated = await prisma.paymentRequest.updateMany({
      where: { id, restaurantId, status: "PENDING" },
      data: {
        status: "ACKNOWLEDGED",
        acknowledgedById: userId,
        acknowledgedAt: new Date(),
      },
    });

    if (updated.count === 0) {
      return res
        .status(409)
        .json({ message: "Request is no longer pending or does not exist." });
    }

    const request = await prisma.paymentRequest.findFirst({
      where: { id, restaurantId },
      select: {
        id: true,
        sessionId: true,
        status: true,
      },
    });

    if (!request) return res.status(404).json({ message: "Request not found." });

    await recordAudit({
      restaurantId,
      actorId: userId,
      action: "PAYMENT_REQUEST_ACKNOWLEDGED",
      entityType: "PAYMENT_REQUEST",
      entityId: request.id,
      ipAddress: getRequestIp(req),
    });

    emitToRestaurantStaff(restaurantId, "payment:request-updated", {
      requestId: request.id,
      status: request.status,
    });

    return res.json({ request });
  } catch (error) {
    console.error("Acknowledge payment request error:", error);
    return res.status(500).json({ message: "Unable to acknowledge request." });
  }
}

/**
 * Waiter confirms money received. Everything that matters happens in one transaction.
 * - Validates authorization, session/request state
 * - Validates amount does not exceed outstanding balance
 * - Inserts Payment row
 * - Updates session.paymentStatus and session.paidAt
 * - Fulfills the payment request if the session is now fully paid
 * - Audits the event
 * Then emits receipt + request updates.
 */
export async function confirmPayment(req: Request, res: Response) {
  const { restaurantId, userId } = req.auth!;
  const requestId = String(req.params.id);

  const parsed = confirmPaymentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid payment details.",
      errors: parsed.error.flatten().fieldErrors,
    });
  }

  const { amount, method } = parsed.data;
  const amountDec = new Prisma.Decimal(amount);

  if (amountDec.lte(0)) {
    return res.status(400).json({ message: "Amount must be positive." });
  }

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const request = await tx.paymentRequest.findFirst({
        where: { id: requestId, restaurantId },
        select: {
          id: true,
          sessionId: true,
          status: true,
        },
      });
      if (!request) throw new Error("REQUEST_NOT_FOUND");
      if (request.status === "FULFILLED" || request.status === "CANCELLED") {
        throw new Error("REQUEST_CLOSED");
      }

      const session = await tx.tableSession.findFirst({
        where: { id: request.sessionId, restaurantId },
        select: {
          id: true,
          status: true,
          paymentStatus: true,
          restaurant: { select: { currency: true } },
        },
      });
      if (!session) throw new Error("SESSION_NOT_FOUND");

      // Sum current billable lines inside the transaction so we see concurrent state.
      const billable = await tx.orderItem.aggregate({
        where: {
          restaurantId,
          order: { sessionId: request.sessionId, restaurantId },
          status: { in: ["PENDING", "ACCEPTED", "PREPARING", "READY", "DELIVERED"] },
        },
        _sum: { quantity: true },
      });
      void billable; // retained for future per-line debugging

      // Aggregate sum needs quantity * unitPrice, which Prisma aggregate can't do.
      const billableLines = await tx.orderItem.findMany({
        where: {
          restaurantId,
          order: { sessionId: request.sessionId, restaurantId },
          status: { in: ["PENDING", "ACCEPTED", "PREPARING", "READY", "DELIVERED"] },
        },
        select: { quantity: true, unitPrice: true },
      });
      let subtotal = new Prisma.Decimal(0);
      for (const line of billableLines) {
        subtotal = subtotal.add(new Prisma.Decimal(line.unitPrice).mul(line.quantity));
      }

      const paymentsAgg = await tx.payment.findMany({
        where: { restaurantId, sessionId: request.sessionId },
        select: { amount: true },
      });
      let totalPaid = new Prisma.Decimal(0);
      for (const p of paymentsAgg) totalPaid = totalPaid.add(new Prisma.Decimal(p.amount));

      const outstanding = subtotal.sub(totalPaid);
      if (outstanding.lte(0)) throw new Error("ALREADY_PAID");
      if (amountDec.gt(outstanding)) throw new Error("OVERPAYMENT");

      const payment = await tx.payment.create({
        data: {
          restaurantId,
          sessionId: request.sessionId,
          paymentRequestId: request.id,
          confirmedById: userId,
          amount: amountDec,
          currency: session.restaurant.currency,
          method,
        },
        select: { id: true, amount: true, confirmedAt: true, method: true },
      });

      const newTotalPaid = totalPaid.add(amountDec);
      const fullyPaid = newTotalPaid.gte(subtotal);

      await tx.tableSession.update({
        where: { id: session.id },
        data: {
          paymentStatus: fullyPaid ? "PAID" : "PARTIALLY_PAID",
          paidAt: fullyPaid ? new Date() : null,
        },
      });

      // Fulfill the request only when the session is fully paid; otherwise keep it open.
      let requestStatus: "PENDING" | "ACKNOWLEDGED" | "FULFILLED" = request.status;
      if (fullyPaid) {
        await tx.paymentRequest.update({
          where: { id: request.id },
          data: { status: "FULFILLED", fulfilledAt: new Date() },
        });
        requestStatus = "FULFILLED";
      }

      return { payment, fullyPaid, sessionId: request.sessionId, requestStatus };
    });

    await recordAudit({
      restaurantId,
      actorId: userId,
      action: "PAYMENT_CONFIRMED",
      entityType: "PAYMENT",
      entityId: outcome.payment.id,
      details: {
        requestId,
        sessionId: outcome.sessionId,
        amount: amountDec.toFixed(2),
        method,
        fullyPaid: outcome.fullyPaid,
      },
      ipAddress: getRequestIp(req),
    });

    // Fan out.
    const receipt = await buildReceipt(outcome.sessionId, restaurantId);
    emitToSession(outcome.sessionId, "payment:confirmed", { receipt });
    emitToSession(outcome.sessionId, "receipt:updated", { receipt });
    emitToRestaurantStaff(restaurantId, "payment:request-updated", {
      requestId,
      status: outcome.requestStatus,
    });

    return res.json({
      payment: {
        id: outcome.payment.id,
        amount: new Prisma.Decimal(outcome.payment.amount).toFixed(2),
        method: outcome.payment.method,
        confirmedAt: outcome.payment.confirmedAt.toISOString(),
      },
      sessionFullyPaid: outcome.fullyPaid,
      receipt,
    });
  } catch (error) {
    if (error instanceof Error) {
      switch (error.message) {
        case "REQUEST_NOT_FOUND":
          return res.status(404).json({ message: "Payment request not found." });
        case "REQUEST_CLOSED":
          return res.status(409).json({ message: "Payment request is already closed." });
        case "SESSION_NOT_FOUND":
          return res.status(404).json({ message: "Session not found." });
        case "ALREADY_PAID":
          return res.status(409).json({ message: "The receipt is already fully paid." });
        case "OVERPAYMENT":
          return res.status(400).json({ message: "Amount exceeds the outstanding balance." });
      }
    }
    console.error("Confirm payment error:", error);
    return res.status(500).json({ message: "Unable to confirm payment." });
  }
}
