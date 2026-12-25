import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Plus,
  Minus,
  Receipt as ReceiptIcon,
  CheckCircle2,
  ShoppingBag,
  BellRing,
  StickyNote,
  Clock,
  X,
} from "lucide-react";

import {
  accessTable,
  cancelGuestOrder,
  fetchGuestMenu,
  fetchGuestOrders,
  fetchGuestReceipt,
  requestPayment,
  submitGuestOrder,
  type GuestOrderSummary,
} from "../../services/guest.service";
import type { MenuCategoryForGuest, Receipt } from "../../types/payment";
import { createGuestSocket } from "../../services/socket";

interface CartLine {
  menuItemId: string;
  name: string;
  price: string;
  quantity: number;
  notes: string;
  notesOpen: boolean;
}

const GUEST_TOKEN_KEY_PREFIX = "smartmenu.guest.";

function readStoredToken(slug: string, qrToken: string) {
  try {
    return sessionStorage.getItem(
      `${GUEST_TOKEN_KEY_PREFIX}${slug}:${qrToken}`,
    );
  } catch {
    return null;
  }
}
function writeStoredToken(slug: string, qrToken: string, value: string | null) {
  try {
    const key = `${GUEST_TOKEN_KEY_PREFIX}${slug}:${qrToken}`;
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

const ITEM_STATUS_LABEL: Record<string, string> = {
  PENDING: "Awaiting kitchen",
  ACCEPTED: "Confirmed",
  PREPARING: "Being prepared",
  READY: "Ready to serve",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

function statusPillClass(status: string) {
  const s = status.toLowerCase();
  return `pill pill-${s}`;
}

function extractError(e: unknown, fallback: string) {
  const r = e as { response?: { data?: { message?: string } } };
  return r?.response?.data?.message ?? fallback;
}

function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export default function CustomerPage() {
  const params = useParams<{ slug: string; qrToken: string }>();
  const slug = params.slug ?? "";
  const qrToken = params.qrToken ?? "";

  const [guestToken, setGuestToken] = useState<string | null>(null);
  const [tableName, setTableName] = useState<string>("");
  const [restaurantName, setRestaurantName] = useState<string>("");
  const [restaurantLogo, setRestaurantLogo] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuCategoryForGuest[]>([]);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [orders, setOrders] = useState<GuestOrderSummary[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [initialError, setInitialError] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [flash, setFlash] = useState<string>("");

  const refreshAll = useCallback(
    async (token: string) => {
      try {
        const [r, os] = await Promise.all([
          fetchGuestReceipt(token),
          fetchGuestOrders(token),
        ]);
        setReceipt(r);
        setOrders(os);
      } catch {
        writeStoredToken(slug, qrToken, null);
      }
    },
    [qrToken, slug],
  );

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!slug || !qrToken) return;
      setInitialError("");
      setLoading(true);

      try {
        let token = readStoredToken(slug, qrToken);
        if (!token) {
          const access = await accessTable(slug, qrToken);
          token = access.guestToken;
          writeStoredToken(slug, qrToken, token);
          if (!cancelled) {
            setTableName(access.table.name);
            setRestaurantName(access.restaurant.name);
            setRestaurantLogo(access.restaurant.logoUrl);
          }
        } else {
          try {
            const access = await accessTable(slug, qrToken);
            if (!cancelled) {
              setTableName(access.table.name);
              setRestaurantName(access.restaurant.name);
              setRestaurantLogo(access.restaurant.logoUrl);
              token = access.guestToken;
              writeStoredToken(slug, qrToken, token);
            }
          } catch {
            writeStoredToken(slug, qrToken, null);
            throw new Error("Guest session expired. Please rescan the QR code.");
          }
        }

        if (cancelled) return;
        setGuestToken(token);

        const [cats, r, os] = await Promise.all([
          fetchGuestMenu(token),
          fetchGuestReceipt(token),
          fetchGuestOrders(token),
        ]);
        if (cancelled) return;
        setMenu(cats);
        setReceipt(r);
        setOrders(os);
      } catch (e) {
        if (!cancelled) {
          setInitialError(extractError(e, (e as Error).message ?? "Unable to open table."));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [slug, qrToken]);

  // Live receipt + order updates via the guest's session room. The server
  // emits receipt:updated, order:*, item:status, payment:* and session:closed
  // to session:{sessionId}; any of these is a trigger to refetch from the API
  // (DB stays authoritative). On (re)connect we also refetch so a brief
  // Wi-Fi drop never leaves the customer staring at a stale bill.
  useEffect(() => {
    if (!guestToken) return;
    const socket = createGuestSocket(guestToken);
    const refetch = () => void refreshAll(guestToken);
    let bounce: ReturnType<typeof setTimeout> | null = null;
    const debounced = () => {
      if (bounce) clearTimeout(bounce);
      bounce = setTimeout(refetch, 250);
    };
    socket.on("connect", refetch);
    socket.on("receipt:updated", debounced);
    socket.on("order:created", debounced);
    socket.on("order:cancelled", debounced);
    socket.on("item:status", debounced);
    socket.on("payment:requested", debounced);
    socket.on("payment:confirmed", debounced);
    socket.on("session:closed", debounced);
    return () => {
      if (bounce) clearTimeout(bounce);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [guestToken, refreshAll]);

  const addToCart = (
    menuItemId: string,
    name: string,
    price: string,
    delta: number,
  ) => {
    setCart((existing) => {
      const idx = existing.findIndex((line) => line.menuItemId === menuItemId);
      if (idx === -1) {
        if (delta <= 0) return existing;
        return [
          ...existing,
          { menuItemId, name, price, quantity: delta, notes: "", notesOpen: false },
        ];
      }
      const next = [...existing];
      const q = next[idx].quantity + delta;
      if (q <= 0) next.splice(idx, 1);
      else next[idx] = { ...next[idx], quantity: q };
      return next;
    });
  };

  const updateCartNotes = (menuItemId: string, notes: string) => {
    setCart((cs) =>
      cs.map((l) => (l.menuItemId === menuItemId ? { ...l, notes } : l)),
    );
  };

  const toggleCartNotes = (menuItemId: string) => {
    setCart((cs) =>
      cs.map((l) =>
        l.menuItemId === menuItemId ? { ...l, notesOpen: !l.notesOpen } : l,
      ),
    );
  };

  const cartTotal = cart.reduce(
    (sum, line) => sum + Number(line.price) * line.quantity,
    0,
  );

  const submitOrder = async () => {
    if (!guestToken || cart.length === 0) return;
    setSubmitting(true);
    setFlash("");
    try {
      const res = await submitGuestOrder(
        guestToken,
        cart.map((line) => ({
          menuItemId: line.menuItemId,
          quantity: line.quantity,
          notes: line.notes.trim() ? line.notes.trim() : undefined,
        })),
      );
      setReceipt(res.receipt);
      setCart([]);
      setFlash(`Order #${res.order.orderNumber} submitted.`);
      await refreshAll(guestToken);
    } catch (e) {
      setFlash(extractError(e, "Unable to submit order."));
    } finally {
      setSubmitting(false);
    }
  };

  const cancelOrder = async (order: GuestOrderSummary) => {
    if (!guestToken) return;
    if (
      !window.confirm(
        `Cancel order #${order.orderNumber}? You can only cancel before the kitchen starts preparing it.`,
      )
    )
      return;
    setCancellingId(order.id);
    setFlash("");
    try {
      const res = await cancelGuestOrder(guestToken, order.id);
      setReceipt(res.receipt);
      setFlash(res.message);
      await refreshAll(guestToken);
    } catch (e) {
      setFlash(extractError(e, "Unable to cancel this order."));
    } finally {
      setCancellingId(null);
    }
  };

  const requestPay = async () => {
    if (!guestToken) return;
    setRequesting(true);
    setFlash("");
    try {
      const req = await requestPayment(guestToken);
      setFlash(
        req.status === "PENDING"
          ? `Payment requested. A waiter will come by. (${req.amountDue})`
          : `Payment is already being handled by a waiter.`,
      );
      await refreshAll(guestToken);
    } catch (e) {
      setFlash(extractError(e, "Could not request payment."));
    } finally {
      setRequesting(false);
    }
  };

  if (loading) {
    return (
      <div className="customer-shell">
        <p className="muted">Opening your table…</p>
      </div>
    );
  }

  if (initialError) {
    return (
      <div className="customer-shell">
        <header className="customer-header">
          <h1>{restaurantName || "SmartMenu"}</h1>
        </header>
        <div className="form-alert">{initialError}</div>
      </div>
    );
  }

  // Group receipt lines by order for the grouped receipt view
  const receiptByOrder = (() => {
    if (!receipt) return [];
    const groups = new Map<
      number,
      { orderNumber: number; lines: typeof receipt.lines; subtotal: number }
    >();
    for (const l of receipt.lines) {
      const g =
        groups.get(l.orderNumber) ??
        { orderNumber: l.orderNumber, lines: [], subtotal: 0 };
      g.lines.push(l);
      g.subtotal += Number(l.lineTotal);
      groups.set(l.orderNumber, g);
    }
    return Array.from(groups.values()).sort((a, b) => a.orderNumber - b.orderNumber);
  })();

  return (
    <div className="customer-shell">
      <header className="customer-header">
        {restaurantLogo ? <img src={restaurantLogo} alt="" /> : null}
        <div>
          <span className="eyebrow">{tableName}</span>
          <h1>{restaurantName}</h1>
        </div>
      </header>

      {flash && <div className="form-success">{flash}</div>}

      <section className="customer-section">
        <div className="section-head">
          <h2>Menu</h2>
          <span className="muted small">
            Tap + to add items, then submit the order
          </span>
        </div>

        {menu.length === 0 ? (
          <p className="muted">Menu is not published yet.</p>
        ) : (
          menu.map((cat) => (
            <div className="menu-category" key={cat.id}>
              <h3>{cat.name}</h3>
              <ul className="menu-items">
                {cat.items.map((item) => {
                  const inCart =
                    cart.find((l) => l.menuItemId === item.id)?.quantity ?? 0;
                  return (
                    <li className="menu-item" key={item.id}>
                      <div>
                        <strong>{item.name}</strong>
                        {item.description && (
                          <p className="muted small">{item.description}</p>
                        )}
                        <span className="price">
                          {item.price} {receipt?.currency ?? ""}
                        </span>
                      </div>
                      <div className="qty-controls">
                        <button
                          onClick={() =>
                            addToCart(item.id, item.name, item.price, -1)
                          }
                          disabled={inCart === 0}
                          aria-label="Remove"
                        >
                          <Minus size={16} />
                        </button>
                        <span>{inCart}</span>
                        <button
                          onClick={() =>
                            addToCart(item.id, item.name, item.price, 1)
                          }
                          aria-label="Add"
                        >
                          <Plus size={16} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </section>

      {cart.length > 0 && (
        <section className="customer-section cart-section">
          <div className="section-head">
            <h2>
              <ShoppingBag size={18} /> Cart
            </h2>
            <span className="muted small">
              Total ~{cartTotal.toFixed(2)} {receipt?.currency ?? ""}
            </span>
          </div>
          <ul className="cart-lines">
            {cart.map((line) => (
              <li key={line.menuItemId} className="cart-line">
                <div className="cart-line-head">
                  <span>
                    {line.quantity} × {line.name}
                  </span>
                  <span>
                    {(Number(line.price) * line.quantity).toFixed(2)}{" "}
                    {receipt?.currency ?? ""}
                  </span>
                </div>
                <button
                  className="cart-note-toggle"
                  onClick={() => toggleCartNotes(line.menuItemId)}
                  aria-expanded={line.notesOpen}
                >
                  <StickyNote size={13} />
                  {line.notes
                    ? `Note: ${line.notes.length > 32 ? line.notes.slice(0, 32) + "…" : line.notes}`
                    : "Add a note (allergies, cooking preferences…)"}
                </button>
                {line.notesOpen && (
                  <textarea
                    className="cart-note-input"
                    placeholder="e.g. no onion, well done"
                    value={line.notes}
                    onChange={(e) =>
                      updateCartNotes(line.menuItemId, e.target.value)
                    }
                    maxLength={500}
                    rows={2}
                  />
                )}
              </li>
            ))}
          </ul>
          <button
            className="ui-button"
            disabled={submitting || cart.length === 0}
            onClick={() => void submitOrder()}
          >
            {submitting ? "Submitting…" : "Submit order"}
          </button>
        </section>
      )}

      {orders.length > 0 && (
        <section className="customer-section">
          <div className="section-head">
            <h2>
              <Clock size={18} /> Your orders
            </h2>
            <span className="muted small">Status updates live</span>
          </div>

          <ul className="order-list">
            {orders.map((order) => {
              const canCancel =
                order.status === "PENDING" &&
                order.items.every((i) => i.status === "PENDING");
              return (
                <li key={order.id} className="order-card">
                  <div className="order-card-head">
                    <div>
                      <strong>Order #{order.orderNumber}</strong>
                      <span className="muted small">
                        {" "}
                        · placed {formatTime(order.createdAt)}
                      </span>
                    </div>
                    {canCancel ? (
                      <button
                        className="link-button danger"
                        onClick={() => void cancelOrder(order)}
                        disabled={cancellingId === order.id}
                      >
                        <X size={13} />
                        {cancellingId === order.id ? "Cancelling…" : "Cancel"}
                      </button>
                    ) : order.status === "CANCELLED" ? (
                      <span className="pill pill-cancelled">Cancelled</span>
                    ) : null}
                  </div>
                  <ul className="order-items">
                    {order.items.map((it) => (
                      <li key={it.id} className="order-item-row">
                        <span>
                          {it.quantity} × {it.name}
                        </span>
                        <span className={statusPillClass(it.status)}>
                          {ITEM_STATUS_LABEL[it.status] ?? it.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>

          <p className="muted small status-key">
            <strong>Awaiting kitchen</strong> — we've received your order.{" "}
            <strong>Being prepared</strong> — the kitchen is on it.{" "}
            <strong>Ready to serve</strong> — a waiter will bring it over
            shortly.
          </p>
        </section>
      )}

      {receipt && (
        <section className="customer-section">
          <div className="section-head">
            <h2>
              <ReceiptIcon size={18} /> Your receipt
            </h2>
            <span
              className={`pill pill-${receipt.computedPaymentStatus.toLowerCase().replace("_", "-")}`}
            >
              {receipt.computedPaymentStatus === "PAID"
                ? "PAID"
                : receipt.computedPaymentStatus === "PARTIALLY_PAID"
                  ? "PARTIALLY PAID"
                  : "UNPAID"}
            </span>
          </div>

          {receiptByOrder.length === 0 ? (
            <p className="muted">
              Nothing ordered yet. Pick items above when you're ready.
            </p>
          ) : (
            <>
              <div className="receipt-orders">
                {receiptByOrder.map((g) => (
                  <div className="receipt-order" key={g.orderNumber}>
                    <header>
                      <strong>Order #{g.orderNumber}</strong>
                      <span className="muted small">
                        {g.subtotal.toFixed(2)} {receipt.currency}
                      </span>
                    </header>
                    <ul className="receipt-lines">
                      {g.lines.map((line) => (
                        <li key={line.orderItemId}>
                          <span className="line-name">
                            {line.quantity} × {line.name}
                          </span>
                          <span className="line-total">
                            {line.lineTotal} {receipt.currency}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              <dl className="receipt-totals">
                <div>
                  <dt>Subtotal</dt>
                  <dd>
                    {receipt.subtotal} {receipt.currency}
                  </dd>
                </div>
                <div>
                  <dt>Paid</dt>
                  <dd>
                    {receipt.totalPaid} {receipt.currency}
                  </dd>
                </div>
                <div className="outstanding">
                  <dt>Outstanding</dt>
                  <dd>
                    {receipt.outstanding} {receipt.currency}
                  </dd>
                </div>
              </dl>

              {receipt.computedPaymentStatus === "PAID" ? (
                <div className="form-success">
                  <CheckCircle2 size={16} /> Thank you — this bill is settled.
                </div>
              ) : (
                <button
                  className="ui-button"
                  onClick={() => void requestPay()}
                  disabled={
                    requesting ||
                    Number(receipt.outstanding) <= 0 ||
                    receipt.session.status !== "OPEN"
                  }
                >
                  <BellRing size={16} />
                  {requesting ? "Requesting…" : "Request payment"}
                </button>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
