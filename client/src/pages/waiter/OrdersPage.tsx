import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ClipboardList,
  CheckCircle2,
  Coffee,
  UtensilsCrossed,
  Clock,
  AlertCircle,
  Bell,
  Hand,
} from "lucide-react";
import axios from "axios";

import {
  fetchIncomingOrders,
  acknowledgeOrder,
  acceptDrink,
  readyDrink,
  deliverItem,
  type WaiterOrder,
  type WaiterOrderItem,
} from "../../services/orders.service";
import { useSocket, useSocketEvent, useDebouncedRefetch } from "../../contexts/SocketContext";

function extractError(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { message?: string } | undefined;
    if (typeof data?.message === "string") return data.message;
  }
  return fallback;
}

function elapsed(iso: string): string {
  const now = Date.now();
  const then = new Date(iso).getTime();
  const seconds = Math.max(0, Math.floor((now - then) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

type Tab = "new" | "preparing" | "ready" | "delivered";

const TAB_LABEL: Record<Tab, string> = {
  new: "New",
  preparing: "In progress",
  ready: "Ready to serve",
  delivered: "Delivered",
};

function categorise(order: WaiterOrder): Tab {
  if (order.status === "CANCELLED") return "delivered";
  const hasReady = order.items.some((i) => i.status === "READY");
  if (hasReady) return "ready";
  const anyActive = order.items.some(
    (i) => i.status === "ACCEPTED" || i.status === "PREPARING",
  );
  if (anyActive) return "preparing";
  if (order.status === "COMPLETED") return "delivered";
  return "new";
}

const ITEM_PILL_CLASS: Record<WaiterOrderItem["status"], string> = {
  PENDING: "pill pill-pending",
  ACCEPTED: "pill pill-accepted",
  PREPARING: "pill pill-preparing",
  READY: "pill pill-ready",
  DELIVERED: "pill pill-delivered",
  CANCELLED: "pill pill-cancelled",
};

export default function OrdersPage() {
  const [orders, setOrders] = useState<WaiterOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("new");
  const [flash, setFlash] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { socket } = useSocket();

  const load = useCallback(async () => {
    try {
      const rows = await fetchIncomingOrders();
      setOrders(rows);
      setError(null);
    } catch (e) {
      setError(extractError(e, "Could not load orders."));
    } finally {
      setLoading(false);
    }
  }, []);

  const refetch = useDebouncedRefetch(load, 250);

  useEffect(() => {
    void load();
  }, [load]);

  // Reconnect = authoritative refresh. Prevents missed orders during a
  // network blip from leaving the waiter staring at a stale queue.
  useEffect(() => {
    if (!socket) return;
    const onConnect = () => refetch();
    socket.on("connect", onConnect);
    return () => {
      socket.off("connect", onConnect);
    };
  }, [socket, refetch]);

  useSocketEvent("order:new", refetch);
  useSocketEvent("order:acknowledged", refetch);
  useSocketEvent("order:cancelled", refetch);
  useSocketEvent("item:accepted", refetch);
  useSocketEvent("item:preparing", refetch);
  useSocketEvent("item:ready", refetch);
  useSocketEvent("item:delivered", refetch);
  useSocketEvent("item:cancelled", refetch);
  useSocketEvent("session:closed", refetch);

  const flashError = (text: string) => {
    setFlash({ kind: "error", text });
    window.setTimeout(() => setFlash(null), 3500);
  };
  const flashSuccess = (text: string) => {
    setFlash({ kind: "success", text });
    window.setTimeout(() => setFlash(null), 2000);
  };

  const run = useCallback(
    async (
      id: string,
      action: () => Promise<unknown>,
      okMessage: string,
      errMessage: string,
    ) => {
      setBusyId(id);
      try {
        await action();
        await load();
        flashSuccess(okMessage);
      } catch (e) {
        flashError(extractError(e, errMessage));
      } finally {
        setBusyId(null);
      }
    },
    [load],
  );

  const counts = useMemo(() => {
    const c = { new: 0, preparing: 0, ready: 0, delivered: 0 };
    for (const o of orders) c[categorise(o)] += 1;
    return c;
  }, [orders]);

  const visible = useMemo(() => orders.filter((o) => categorise(o) === tab), [orders, tab]);

  if (loading) return <div className="kitchen-empty">Loading orders…</div>;

  return (
    <div className="waiter-orders">
      <header className="kitchen-head">
        <div>
          <span className="eyebrow">SERVICE FLOOR</span>
          <h1>
            <ClipboardList size={22} strokeWidth={1.7} /> Incoming orders
          </h1>
          <p className="kitchen-sub">
            Acknowledge new orders so the customer knows you've seen them.
            Deliver READY items. Drinks accepted and readied here.
          </p>
        </div>
      </header>

      <nav className="waiter-tabs" aria-label="Order filters">
        {(Object.keys(TAB_LABEL) as Tab[]).map((key) => (
          <button
            key={key}
            className={`waiter-tab ${tab === key ? "active" : ""}`}
            onClick={() => setTab(key)}
          >
            {TAB_LABEL[key]} <span className="count">{counts[key]}</span>
          </button>
        ))}
      </nav>

      {flash && (
        <div className={`kitchen-flash ${flash.kind}`} role="status">
          {flash.kind === "error" ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
          <span>{flash.text}</span>
        </div>
      )}
      {error && (
        <div className="kitchen-flash error" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {visible.length === 0 ? (
        <div className="kitchen-empty">
          <ClipboardList size={28} strokeWidth={1.4} />
          <h2>Nothing {TAB_LABEL[tab].toLowerCase()}</h2>
          <p>Keep an eye on this page — new orders land automatically.</p>
        </div>
      ) : (
        <ul className="waiter-order-list">
          {visible.map((order) => (
            <li key={order.id} className="waiter-order-card">
              <header className="waiter-order-head">
                <div>
                  <strong>Order #{order.orderNumber}</strong>
                  <div className="waiter-order-sub">
                    {order.tableName} · placed {elapsed(order.createdAt)} ago
                  </div>
                </div>
                <div className="waiter-order-flags">
                  {order.acknowledgedAt ? (
                    <span className="pill pill-accepted">
                      <CheckCircle2 size={12} /> acknowledged
                    </span>
                  ) : (
                    <button
                      className="kitchen-btn ghost"
                      disabled={busyId === order.id}
                      onClick={() =>
                        run(
                          order.id,
                          () => acknowledgeOrder(order.id),
                          "Order acknowledged",
                          "Could not acknowledge.",
                        )
                      }
                    >
                      <Hand size={13} /> Acknowledge
                    </button>
                  )}
                </div>
              </header>
              <ul className="waiter-item-list">
                {order.items.map((it) => (
                  <li key={it.id} className="waiter-item-row">
                    <div className="waiter-item-left">
                      {it.type === "DRINK" ? (
                        <Coffee size={14} />
                      ) : (
                        <UtensilsCrossed size={14} />
                      )}
                      <span>
                        {it.quantity} × {it.name}
                      </span>
                      {it.notes && <em className="waiter-item-note">“{it.notes}”</em>}
                    </div>
                    <div className="waiter-item-right">
                      <span className={ITEM_PILL_CLASS[it.status]}>
                        {it.status.replace("_", " ").toLowerCase()}
                      </span>
                      {it.type !== "FOOD" && it.status === "PENDING" && (
                        <button
                          className="kitchen-btn ghost"
                          disabled={busyId === it.id}
                          onClick={() =>
                            run(
                              it.id,
                              () => acceptDrink(it.id),
                              `Accepted ${it.name}`,
                              "Could not accept drink.",
                            )
                          }
                        >
                          Accept
                        </button>
                      )}
                      {it.type !== "FOOD" && it.status === "ACCEPTED" && (
                        <button
                          className="kitchen-btn ghost"
                          disabled={busyId === it.id}
                          onClick={() =>
                            run(
                              it.id,
                              () => readyDrink(it.id),
                              `${it.name} ready`,
                              "Could not mark ready.",
                            )
                          }
                        >
                          Ready
                        </button>
                      )}
                      {it.status === "READY" && (
                        <button
                          className="kitchen-btn primary"
                          disabled={busyId === it.id}
                          onClick={() =>
                            run(
                              it.id,
                              () => deliverItem(it.id),
                              `Delivered ${it.name}`,
                              "Could not deliver.",
                            )
                          }
                        >
                          <Bell size={13} /> Deliver
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <footer className="waiter-order-foot">
                <Clock size={13} />
                <span>
                  {order.items.filter((i) => i.status !== "DELIVERED" && i.status !== "CANCELLED").length} outstanding ·{" "}
                  {order.items.filter((i) => i.status === "DELIVERED").length} delivered
                </span>
              </footer>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
