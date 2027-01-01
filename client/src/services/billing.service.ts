import { api } from "./api";

export type SubscriptionStatus = "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELLED";
export type BillingReason = "trial" | "active" | "past_due_grace" | "lapsed" | "none";

export interface BillingSummary {
  status: SubscriptionStatus;
  entitled: boolean;
  inTrial: boolean;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  subscriptionId: string | null;
  daysLeft: number | null;
  reason: BillingReason;
}

export async function getBillingStatus(): Promise<BillingSummary> {
  const response = await api.get<{ billing: BillingSummary }>("/api/billing/status");
  return response.data.billing;
}

export async function startCheckout(): Promise<string> {
  const response = await api.post<{ url: string }>("/api/billing/checkout");
  return response.data.url;
}
