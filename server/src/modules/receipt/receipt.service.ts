import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/prisma.js";

/**
 * Item statuses that are billable. CANCELLED items are never charged.
 * PENDING / ACCEPTED / PREPARING / READY / DELIVERED all contribute to the bill,
 * because the order was placed; cancellation is the only exit from charging.
 */
const BILLABLE_ITEM_STATUSES = [
  "PENDING",
  "ACCEPTED",
  "PREPARING",
  "READY",
  "DELIVERED",
] as const;

export interface ReceiptLine {
  orderItemId: string;
  orderId: string;
  orderNumber: number;
  name: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  status: string;
}

export interface ReceiptSnapshot {
  session: {
    id: string;
    status: string;
    paymentStatus: string;
    openedAt: string;
    closedAt: string | null;
    paidAt: string | null;
  };
  table: { id: string; name: string };
  restaurant: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    phone: string | null;
    email: string | null;
    address: string | null;
    currency: string;
  };
  lines: ReceiptLine[];
  subtotal: string;
  totalPaid: string;
  outstanding: string;
  currency: string;
  computedPaymentStatus: "UNPAID" | "PARTIALLY_PAID" | "PAID";
  payments: Array<{
    id: string;
    amount: string;
    method: string;
    confirmedAt: string;
  }>;
}

function toDecimalString(value: Prisma.Decimal | string | number | null): string {
  if (value === null || value === undefined) return "0.00";
  return new Prisma.Decimal(value).toFixed(2);
}

/**
 * Derive the receipt for a table session from authoritative DB data.
 * No client input touches this calculation.
 */
export async function buildReceipt(
  sessionId: string,
  restaurantId: string,
): Promise<ReceiptSnapshot | null> {
  const session = await prisma.tableSession.findFirst({
    where: { id: sessionId, restaurantId },
    select: {
      id: true,
      status: true,
      paymentStatus: true,
      openedAt: true,
      closedAt: true,
      paidAt: true,
      tableId: true,
      restaurantId: true,
      table: { select: { id: true, name: true } },
      restaurant: {
        select: {
          id: true,
          name: true,
          slug: true,
          logoUrl: true,
          phone: true,
          email: true,
          address: true,
          currency: true,
        },
      },
    },
  });

  if (!session) return null;

  const orders = await prisma.order.findMany({
    where: { sessionId, restaurantId },
    select: {
      id: true,
      orderNumber: true,
      items: {
        where: { status: { in: [...BILLABLE_ITEM_STATUSES] } },
        select: {
          id: true,
          name: true,
          quantity: true,
          unitPrice: true,
          status: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  const lines: ReceiptLine[] = [];
  let subtotal = new Prisma.Decimal(0);

  for (const order of orders) {
    for (const item of order.items) {
      const unitPrice = new Prisma.Decimal(item.unitPrice);
      const lineTotal = unitPrice.mul(item.quantity);
      subtotal = subtotal.add(lineTotal);

      lines.push({
        orderItemId: item.id,
        orderId: order.id,
        orderNumber: order.orderNumber,
        name: item.name,
        quantity: item.quantity,
        unitPrice: unitPrice.toFixed(2),
        lineTotal: lineTotal.toFixed(2),
        status: item.status,
      });
    }
  }

  const paymentRows = await prisma.payment.findMany({
    where: { sessionId, restaurantId },
    select: {
      id: true,
      amount: true,
      method: true,
      confirmedAt: true,
    },
    orderBy: { confirmedAt: "asc" },
  });

  let totalPaid = new Prisma.Decimal(0);
  for (const p of paymentRows) {
    totalPaid = totalPaid.add(new Prisma.Decimal(p.amount));
  }

  const outstanding = subtotal.sub(totalPaid);
  const outstandingClamped = outstanding.lt(0) ? new Prisma.Decimal(0) : outstanding;

  let computedPaymentStatus: "UNPAID" | "PARTIALLY_PAID" | "PAID";
  if (totalPaid.eq(0)) computedPaymentStatus = "UNPAID";
  else if (outstanding.lte(0) && subtotal.gt(0)) computedPaymentStatus = "PAID";
  else computedPaymentStatus = "PARTIALLY_PAID";

  return {
    session: {
      id: session.id,
      status: session.status,
      paymentStatus: session.paymentStatus,
      openedAt: session.openedAt.toISOString(),
      closedAt: session.closedAt?.toISOString() ?? null,
      paidAt: session.paidAt?.toISOString() ?? null,
    },
    table: session.table,
    restaurant: session.restaurant,
    lines,
    subtotal: subtotal.toFixed(2),
    totalPaid: totalPaid.toFixed(2),
    outstanding: outstandingClamped.toFixed(2),
    currency: session.restaurant.currency,
    computedPaymentStatus,
    payments: paymentRows.map((p) => ({
      id: p.id,
      amount: toDecimalString(p.amount),
      method: p.method,
      confirmedAt: p.confirmedAt.toISOString(),
    })),
  };
}

export { BILLABLE_ITEM_STATUSES };
