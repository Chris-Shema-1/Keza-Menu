import axios from "axios";
import type {
  MenuCategoryForGuest,
  Receipt,
} from "../types/payment";

const API_URL = import.meta.env.VITE_API_URL;

interface AccessResponse {
  guestToken: string;
  session: { id: string; openedAt: string };
  table: { id: string; name: string };
  restaurant: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    currency: string;
  };
}

/** Guest requests don't share the staff axios instance — no refresh cookie, no
 *  bearer swapping. Calls carry the guest token on Authorization directly. */
function guestClient(token?: string) {
  return axios.create({
    baseURL: API_URL,
    headers: token
      ? { "Content-Type": "application/json", Authorization: `Bearer ${token}` }
      : { "Content-Type": "application/json" },
  });
}

export async function accessTable(slug: string, qrToken: string) {
  const res = await guestClient().post<AccessResponse>(
    `/api/public/restaurants/${encodeURIComponent(slug)}/tables/${encodeURIComponent(qrToken)}/access`,
  );
  return res.data;
}

export async function fetchGuestMenu(token: string) {
  const res = await guestClient(token).get<{ categories: MenuCategoryForGuest[] }>(
    "/api/guest/menu",
  );
  return res.data.categories;
}

export async function fetchGuestReceipt(token: string) {
  const res = await guestClient(token).get<{ receipt: Receipt }>(
    "/api/guest/receipt",
  );
  return res.data.receipt;
}

export interface GuestOrderLine {
  menuItemId: string;
  quantity: number;
  notes?: string;
}

export async function submitGuestOrder(
  token: string,
  items: GuestOrderLine[],
  notes?: string,
) {
  const res = await guestClient(token).post<{
    message: string;
    order: {
      id: string;
      orderNumber: number;
      status: string;
      items: Array<{ id: string; name: string; quantity: number; unitPrice: string }>;
    };
    receipt: Receipt;
  }>("/api/guest/orders", { items, notes });
  return res.data;
}

export interface GuestOrderSummary {
  id: string;
  orderNumber: number;
  status:
    | "PENDING"
    | "IN_PROGRESS"
    | "READY"
    | "COMPLETED"
    | "CANCELLED";
  createdAt: string;
  items: Array<{
    id: string;
    name: string;
    quantity: number;
    unitPrice: string;
    status:
      | "PENDING"
      | "ACCEPTED"
      | "PREPARING"
      | "READY"
      | "DELIVERED"
      | "CANCELLED";
  }>;
}

export async function fetchGuestOrders(token: string) {
  const res = await guestClient(token).get<{ orders: GuestOrderSummary[] }>(
    "/api/guest/orders",
  );
  return res.data.orders;
}

export async function cancelGuestOrder(token: string, orderId: string) {
  const res = await guestClient(token).delete<{
    message: string;
    receipt: Receipt;
  }>(`/api/guest/orders/${encodeURIComponent(orderId)}`);
  return res.data;
}

export async function requestPayment(token: string) {
  const res = await guestClient(token).post<{
    request: {
      id: string;
      status: string;
      amountDue: string;
      createdAt: string;
    };
  }>("/api/guest/payment-requests");
  return res.data.request;
}
