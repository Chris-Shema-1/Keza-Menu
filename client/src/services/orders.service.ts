import { api } from "./api";

export interface KitchenItem {
  id: string;
  orderId: string;
  orderNumber: number;
  tableName: string;
  sessionId: string;
  name: string;
  quantity: number;
  notes: string | null;
  status: "PENDING" | "ACCEPTED" | "PREPARING" | "READY";
  chefId: string | null;
  chefName: string | null;
  isMine: boolean;
  acceptedAt: string | null;
  createdAt: string;
}

export interface WaiterOrderItem {
  id: string;
  name: string;
  quantity: number;
  notes: string | null;
  status: "PENDING" | "ACCEPTED" | "PREPARING" | "READY" | "DELIVERED" | "CANCELLED";
  type: "FOOD" | "DRINK" | "OTHER";
  chefId: string | null;
  chefName: string | null;
  acceptedAt: string | null;
  readyAt: string | null;
  deliveredAt: string | null;
}

export interface WaiterOrder {
  id: string;
  orderNumber: number;
  status: "PENDING" | "IN_PROGRESS" | "READY" | "COMPLETED" | "CANCELLED";
  source: "QR_CODE" | "WAITER";
  notes: string | null;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  createdAt: string;
  sessionId: string;
  tableId: string;
  tableName: string;
  sessionStatus: string;
  sessionPaymentStatus: string;
  items: WaiterOrderItem[];
}

export interface OpenSession {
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

export async function fetchKitchenQueue(): Promise<KitchenItem[]> {
  const res = await api.get<{ queue: KitchenItem[] }>("/api/kitchen/queue");
  return res.data.queue;
}

export async function acceptKitchenItem(id: string) {
  const res = await api.post<{ item: { id: string; status: string; acceptedAt: string | null } }>(
    `/api/kitchen/items/${encodeURIComponent(id)}/accept`,
  );
  return res.data.item;
}

export async function startPreparingItem(id: string) {
  const res = await api.post(`/api/kitchen/items/${encodeURIComponent(id)}/start`);
  return res.data;
}

export async function markItemReady(id: string) {
  const res = await api.post(`/api/kitchen/items/${encodeURIComponent(id)}/ready`);
  return res.data;
}

export async function fetchIncomingOrders(): Promise<WaiterOrder[]> {
  const res = await api.get<{ orders: WaiterOrder[] }>("/api/service/orders");
  return res.data.orders;
}

export async function acknowledgeOrder(id: string) {
  const res = await api.post(`/api/service/orders/${encodeURIComponent(id)}/acknowledge`);
  return res.data;
}

export async function acceptDrink(id: string) {
  const res = await api.post(`/api/service/items/${encodeURIComponent(id)}/accept-drink`);
  return res.data;
}

export async function readyDrink(id: string) {
  const res = await api.post(`/api/service/items/${encodeURIComponent(id)}/ready-drink`);
  return res.data;
}

export async function deliverItem(id: string) {
  const res = await api.post(`/api/service/items/${encodeURIComponent(id)}/deliver`);
  return res.data;
}

export async function fetchOpenSessions(): Promise<OpenSession[]> {
  const res = await api.get<{ sessions: OpenSession[] }>("/api/sessions/open");
  return res.data.sessions;
}

export async function closeSession(id: string, force = false) {
  const res = await api.post(`/api/sessions/${encodeURIComponent(id)}/close`, undefined, {
    params: force ? { force: 1 } : {},
  });
  return res.data;
}
