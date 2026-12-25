import { useCallback, useEffect, useMemo, useState } from "react";
import { ChefHat, Flame, Check, ClipboardList, Clock, AlertCircle } from "lucide-react";
import axios from "axios";

import {
  fetchKitchenQueue,
  acceptKitchenItem,
  startPreparingItem,
  markItemReady,
  type KitchenItem,
} from "../../services/orders.service";
import { useSocket, useSocketEvent, useDebouncedRefetch } from "../../contexts/SocketContext";

type Tab = "all" | "mine";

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
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m ago`;
}

export default function KitchenPage() {
  const [items, setItems] = useState<KitchenItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("all");
  const { socket } = useSocket();

  const load = useCallback(async () => {
    try {
      const queue = await fetchKitchenQueue();
      setItems(queue);
      setError(null);
    } catch (e) {
      setError(extractError(e, "Could not load the kitchen queue."));
    } finally {
      setLoading(false);
    }
  }, []);

  // Debounced so a burst of item events from one new order triggers one
  // refetch, not six.
  const refetch = useDebouncedRefetch(load, 250);

  // Initial load. We also refetch on every (re)connect so a chef who was
  // offline during an order catches up the moment the socket comes back.
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!socket) return;
    const onConnect = () => refetch();
    socket.on("connect", onConnect);
    return () => {
      socket.off("connect", onConnect);
    };
  }, [socket, refetch]);

  // Any kitchen-relevant event → refetch authoritative queue. Database is
  // the source of truth; events are just signals.
  useSocketEvent("kitchen:item:new", refetch);
  useSocketEvent("item:accepted", refetch);
  useSocketEvent("item:preparing", refetch);
  useSocketEvent("item:ready", refetch);
  useSocketEvent("item:delivered", refetch);
  useSocketEvent("item:cancelled", refetch);
  useSocketEvent("order:cancelled", refetch);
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
    async (id: string, action: () => Promise<unknown>, okMessage: string, errMessage: string) => {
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

  const grouped = useMemo(() => {
    const filtered = tab === "mine"
      ? items.filter((i) => i.isMine)
      : items;
    const buckets = {
      PENDING: [] as KitchenItem[],
      ACCEPTED: [] as KitchenItem[],
      PREPARING: [] as KitchenItem[],
      READY: [] as KitchenItem[],
    };
    for (const it of filtered) buckets[it.status].push(it);
    return buckets;
  }, [items, tab]);

  const pendingCount = items.filter((i) => i.status === "PENDING").length;
  const mineCount = items.filter((i) => i.isMine).length;

  if (loading) return <div className="kitchen-empty">Loading kitchen queue…</div>;

  return (
    <div className="kitchen-page">
      <header className="kitchen-head">
        <div>
          <span className="eyebrow">KITCHEN</span>
          <h1>
            <ChefHat size={22} strokeWidth={1.7} /> Tonight's queue
          </h1>
          <p className="kitchen-sub">
            FOOD only — drinks go to service. Press Accept to claim a ticket, then Start, then Ready.
          </p>
        </div>
        <div className="kitchen-tabs">
          <button
            className={`kitchen-tab ${tab === "all" ? "active" : ""}`}
            onClick={() => setTab("all")}
          >
            All items <span className="count">{items.length}</span>
          </button>
          <button
            className={`kitchen-tab ${tab === "mine" ? "active" : ""}`}
            onClick={() => setTab("mine")}
          >
            Mine <span className="count">{mineCount}</span>
          </button>
        </div>
      </header>

      {flash && (
        <div className={`kitchen-flash ${flash.kind}`} role="status">
          {flash.kind === "error" ? <AlertCircle size={16} /> : <Check size={16} />}
          <span>{flash.text}</span>
        </div>
      )}

      {error && (
        <div className="kitchen-flash error" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {items.length === 0 && (
        <div className="kitchen-empty">
          <ClipboardList size={30} strokeWidth={1.4} />
          <h2>Nothing in the queue</h2>
          <p>New food tickets will show up here as customers order.</p>
        </div>
      )}

      {items.length > 0 && (
        <div className="kitchen-columns">
          <KitchenColumn
            title="Waiting"
            hint={pendingCount === 0 ? "No pending tickets" : `${pendingCount} new`}
            tone="pending"
            items={grouped.PENDING}
            renderActions={(it) => (
              <button
                className="kitchen-btn primary"
                disabled={busyId === it.id}
                onClick={() =>
                  run(
                    it.id,
                    () => acceptKitchenItem(it.id),
                    `Accepted ${it.name}`,
                    "Could not accept — someone else may have taken it.",
                  )
                }
              >
                Accept
              </button>
            )}
          />
          <KitchenColumn
            title="Accepted"
            hint="Ready to start"
            tone="accepted"
            items={grouped.ACCEPTED}
            renderActions={(it) => (
              <button
                className="kitchen-btn primary"
                disabled={busyId === it.id || !it.isMine}
                title={!it.isMine ? "Only the assigned chef can start this" : undefined}
                onClick={() =>
                  run(
                    it.id,
                    () => startPreparingItem(it.id),
                    `Started ${it.name}`,
                    "Could not start.",
                  )
                }
              >
                <Flame size={14} /> Start
              </button>
            )}
          />
          <KitchenColumn
            title="Preparing"
            hint="In progress"
            tone="preparing"
            items={grouped.PREPARING}
            renderActions={(it) => (
              <button
                className="kitchen-btn primary"
                disabled={busyId === it.id || !it.isMine}
                title={!it.isMine ? "Only the assigned chef can mark this ready" : undefined}
                onClick={() =>
                  run(
                    it.id,
                    () => markItemReady(it.id),
                    `Ready: ${it.name}`,
                    "Could not mark ready.",
                  )
                }
              >
                <Check size={14} /> Mark ready
              </button>
            )}
          />
          <KitchenColumn
            title="Ready for service"
            hint="Waiter picks up"
            tone="ready"
            items={grouped.READY}
            renderActions={() => null}
          />
        </div>
      )}
    </div>
  );
}

interface ColumnProps {
  title: string;
  hint: string;
  tone: "pending" | "accepted" | "preparing" | "ready";
  items: KitchenItem[];
  renderActions: (it: KitchenItem) => React.ReactNode;
}

function KitchenColumn({ title, hint, tone, items, renderActions }: ColumnProps) {
  return (
    <section className={`kitchen-column tone-${tone}`}>
      <header className="kitchen-column-head">
        <h2>{title}</h2>
        <span>{hint}</span>
      </header>
      {items.length === 0 ? (
        <div className="kitchen-column-empty">—</div>
      ) : (
        <ul className="kitchen-tickets">
          {items.map((it) => (
            <li key={it.id} className={`kitchen-ticket ${it.isMine ? "mine" : ""}`}>
              <div className="kitchen-ticket-head">
                <div>
                  <strong>
                    {it.quantity} × {it.name}
                  </strong>
                  <div className="kitchen-ticket-meta">
                    Order #{it.orderNumber} · {it.tableName}
                  </div>
                </div>
                <div className="kitchen-ticket-time">
                  <Clock size={13} /> {elapsed(it.createdAt)}
                </div>
              </div>
              {it.notes && <div className="kitchen-ticket-notes">“{it.notes}”</div>}
              {it.chefName && (
                <div className="kitchen-ticket-chef">
                  Assigned: {it.chefName} {it.isMine && <em>(you)</em>}
                </div>
              )}
              <div className="kitchen-ticket-actions">{renderActions(it)}</div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
