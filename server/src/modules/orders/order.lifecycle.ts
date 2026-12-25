/**
 * Phase 5 shared order-lifecycle service.
 *
 * Two jobs:
 *   1. Allocate a per-restaurant orderNumber under concurrency. The DB has a
 *      unique constraint on (restaurantId, orderNumber); we retry on P2002 so
 *      a race just loses the round, not the request.
 *   2. Derive the overall Order.status from its OrderItems and update it
 *      inside a transaction. The DB stays the source of truth — no React
 *      state, no computed field living only in memory.
 *
 * The item-status transition map is also exported so the chef and waiter
 * modules validate against the same rules. A bad transition from an endpoint
 * is a 409, not a 500.
 */

import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/prisma.js";

export const ACTIVE_ITEM_STATUSES = [
  "PENDING",
  "ACCEPTED",
  "PREPARING",
  "READY",
] as const;

export const NON_CANCELLED_STATUSES = [
  "PENDING",
  "ACCEPTED",
  "PREPARING",
  "READY",
  "DELIVERED",
] as const;

type ItemStatus =
  | "PENDING"
  | "ACCEPTED"
  | "PREPARING"
  | "READY"
  | "DELIVERED"
  | "CANCELLED";

type OrderStatus =
  | "PENDING"
  | "IN_PROGRESS"
  | "READY"
  | "COMPLETED"
  | "CANCELLED";

/**
 * Derive the overall Order.status from its items.
 *
 * Rules:
 *   - CANCELLED  — every item is CANCELLED.
 *   - COMPLETED  — every non-cancelled item is DELIVERED, at least one delivered.
 *   - READY      — every non-cancelled item is READY or DELIVERED, at least one READY.
 *   - IN_PROGRESS— at least one item is ACCEPTED/PREPARING/READY/DELIVERED.
 *   - PENDING    — no item has progressed past PENDING.
 *
 * An empty item list (which shouldn't happen) stays PENDING so nothing
 * silently closes as COMPLETED.
 */
export function deriveOrderStatus(items: Array<{ status: ItemStatus }>): OrderStatus {
  if (items.length === 0) return "PENDING";

  const allCancelled = items.every((i) => i.status === "CANCELLED");
  if (allCancelled) return "CANCELLED";

  const nonCancelled = items.filter((i) => i.status !== "CANCELLED");
  const allDelivered = nonCancelled.every((i) => i.status === "DELIVERED");
  if (allDelivered) return "COMPLETED";

  const allReadyOrDelivered = nonCancelled.every(
    (i) => i.status === "READY" || i.status === "DELIVERED",
  );
  if (allReadyOrDelivered) return "READY";

  const anyPastPending = items.some(
    (i) =>
      i.status === "ACCEPTED" ||
      i.status === "PREPARING" ||
      i.status === "READY" ||
      i.status === "DELIVERED",
  );
  if (anyPastPending) return "IN_PROGRESS";

  return "PENDING";
}

/**
 * Recompute and persist Order.status inside an existing transaction. Call this
 * after every item-status change so the overall record stays truthful.
 */
export async function recomputeOrderStatus(
  tx: Prisma.TransactionClient,
  orderId: string,
  restaurantId: string,
): Promise<OrderStatus | null> {
  const items = await tx.orderItem.findMany({
    where: { orderId, restaurantId },
    select: { status: true },
  });
  if (items.length === 0) return null;

  const next = deriveOrderStatus(items as Array<{ status: ItemStatus }>);
  await tx.order.update({
    where: { id: orderId },
    data: { status: next },
  });
  return next;
}

/**
 * Valid item-status transitions for staff actions. Used by chef + waiter
 * endpoints to reject illegal moves before touching the DB.
 */
export const VALID_ITEM_TRANSITIONS: Record<ItemStatus, ItemStatus[]> = {
  PENDING: ["ACCEPTED", "CANCELLED"],
  ACCEPTED: ["PREPARING", "READY", "CANCELLED"],
  PREPARING: ["READY", "CANCELLED"],
  READY: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

export function canTransition(from: ItemStatus, to: ItemStatus): boolean {
  return VALID_ITEM_TRANSITIONS[from]?.includes(to) ?? false;
}

/**
 * Concurrency-safe orderNumber allocation.
 *
 * The caller passes a function that takes the attempted orderNumber and runs a
 * transaction that creates the Order with it. If two requests race, one hits
 * the (restaurantId, orderNumber) unique constraint (P2002) and we try again
 * with the next number. The retry bound is small because contention is fast —
 * unbounded retries would mask a genuine schema bug.
 */
export async function allocateOrderNumberWithRetry<T>(
  attempt: (orderNumber: number) => Promise<T>,
  restaurantId: string,
  maxAttempts = 5,
): Promise<T> {
  let lastError: unknown = null;
  for (let i = 0; i < maxAttempts; i++) {
    const maxOrder = await prisma.order.aggregate({
      where: { restaurantId },
      _max: { orderNumber: true },
    });
    const nextOrderNumber = (maxOrder._max.orderNumber ?? 0) + 1 + i;

    try {
      return await attempt(nextOrderNumber);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        lastError = error;
        continue;
      }
      throw error;
    }
  }
  throw lastError ?? new Error("Failed to allocate order number after retries.");
}
