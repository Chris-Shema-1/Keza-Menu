import { api } from "./api";
import type {
  PaymentMethod,
  PaymentRequestListItem,
  Receipt,
} from "../types/payment";

export async function listPaymentRequests(status?: string) {
  const res = await api.get<{ requests: PaymentRequestListItem[] }>(
    "/api/payments/requests",
    { params: status ? { status } : {} },
  );
  return res.data.requests;
}

export async function getPaymentRequest(id: string) {
  const res = await api.get<{
    request: PaymentRequestListItem;
    receipt: Receipt;
  }>(`/api/payments/requests/${encodeURIComponent(id)}`);
  return res.data;
}

export async function acknowledgePaymentRequest(id: string) {
  const res = await api.patch<{
    request: { id: string; sessionId: string; status: string };
  }>(`/api/payments/requests/${encodeURIComponent(id)}/acknowledge`);
  return res.data.request;
}

export async function confirmPayment(
  id: string,
  amount: string,
  method: PaymentMethod,
) {
  const res = await api.post<{
    payment: { id: string; amount: string; method: string; confirmedAt: string };
    sessionFullyPaid: boolean;
    receipt: Receipt;
  }>(`/api/payments/requests/${encodeURIComponent(id)}/confirm`, {
    amount,
    method,
  });
  return res.data;
}
