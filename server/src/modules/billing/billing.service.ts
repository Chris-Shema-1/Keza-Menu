import { prisma } from "../../config/prisma.js";
import type { Restaurant, SubscriptionStatus } from "../../generated/prisma/client.js";

const TRIAL_DAYS = Number(process.env.BILLING_TRIAL_DAYS ?? 14);
const GRACE_DAYS = Number(process.env.BILLING_GRACE_DAYS ?? 3);

export interface BillingSummary {
  status: SubscriptionStatus;
  entitled: boolean;
  inTrial: boolean;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  subscriptionId: string | null;
  daysLeft: number | null;
  reason: "trial" | "active" | "past_due_grace" | "lapsed" | "none";
}

export function trialEndFor(createdAt: Date): Date {
  return new Date(createdAt.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000);
}

function daysBetween(from: Date, to: Date): number {
  return Math.ceil((to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000));
}

export function summarize(restaurant: Restaurant, now = new Date()): BillingSummary {
  const trialEndsAt = restaurant.trialEndsAt;
  const periodEnd = restaurant.subscriptionCurrentPeriodEnd;
  const inTrial =
    restaurant.subscriptionStatus === "TRIALING" &&
    !!trialEndsAt &&
    trialEndsAt.getTime() > now.getTime();

  let entitled = false;
  let reason: BillingSummary["reason"] = "none";

  if (restaurant.subscriptionStatus === "ACTIVE") {
    entitled = true;
    reason = "active";
  } else if (inTrial) {
    entitled = true;
    reason = "trial";
  } else if (restaurant.subscriptionStatus === "PAST_DUE" && periodEnd) {
    const graceEnd = new Date(periodEnd.getTime() + GRACE_DAYS * 24 * 60 * 60 * 1000);
    if (graceEnd.getTime() > now.getTime()) {
      entitled = true;
      reason = "past_due_grace";
    } else {
      reason = "lapsed";
    }
  } else {
    reason = "lapsed";
  }

  const horizon =
    reason === "trial"
      ? trialEndsAt
      : reason === "active" || reason === "past_due_grace"
      ? periodEnd
      : null;

  return {
    status: restaurant.subscriptionStatus,
    entitled,
    inTrial,
    trialEndsAt: trialEndsAt ? trialEndsAt.toISOString() : null,
    currentPeriodEnd: periodEnd ? periodEnd.toISOString() : null,
    subscriptionId: restaurant.subscriptionId,
    daysLeft: horizon ? Math.max(daysBetween(now, horizon), 0) : null,
    reason,
  };
}

export async function getSummary(restaurantId: string): Promise<BillingSummary | null> {
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId } });
  if (!r) return null;
  return summarize(r);
}

export function trialDays(): number {
  return TRIAL_DAYS;
}
