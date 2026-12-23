import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Plus,
  Minus,
  Receipt as ReceiptIcon,
  CheckCircle2,
  ShoppingBag,
  BellRing,
} from "lucide-react";

import {
  accessTable,
  fetchGuestMenu,
  fetchGuestReceipt,
  requestPayment,
  submitGuestOrder,
} from "../../services/guest.service";
import type {
  MenuCategoryForGuest,
  Receipt,
} from "../../types/payment";

interface CartLine {
  menuItemId: string;
  name: string;
  price: string;
  quantity: number;
}

const GUEST_TOKEN_KEY_PREFIX = "smartmenu.guest.";

/** Tab-scoped storage so a shared tablet at a table doesn't leak sessions
 *  across different customers who re-open the URL. */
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
  const [cart, setCart] = useState<CartLine[]>([]);
  const [initialError, setInitialError] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [flash, setFlash] = useState<string>("");
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const refreshReceipt = useCallback(
    async (token: string) => {
      try {
        const r = await fetchGuestReceipt(token);
        setReceipt(r);
      } catch {
        // If the token is invalid (stale), reset and re-access.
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
          // Token exists but we don't have the table name — re-access to populate.
          try {
            const access = await accessTable(slug, qrToken);
            if (!cancelled) {
              setTableName(access.table.name);
              setRestaurantName(access.restaurant.name);
              setRestaurantLogo(access.restaurant.logoUrl);
              // If backend handed us a fresh token because the old one expired, swap.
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

        const [cats, r] = await Promise.all([
          fetchGuestMenu(token),
          fetchGuestReceipt(token),
        ]);
        if (cancelled) return;
        setMenu(cats);
        setReceipt(r);
      } catch (e) {
        if (!cancelled) {
          const msg =
            (e as { response?: { data?: { message?: string } } })?.response?.data
              ?.message ??
            (e as Error).message ??
            "Unable to open table.";
          setInitialError(msg);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [slug, qrToken]);

  useEffect(() => {
    if (!guestToken) return;
    pollRef.current = setInterval(() => {
      void refreshReceipt(guestToken);
    }, 8000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [guestToken, refreshReceipt]);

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
        return [...existing, { menuItemId, name, price, quantity: delta }];
      }
      const next = [...existing];
      const q = next[idx].quantity + delta;
      if (q <= 0) next.splice(idx, 1);
      else next[idx] = { ...next[idx], quantity: q };
      return next;
    });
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
        })),
      );
      setReceipt(res.receipt);
      setCart([]);
      setFlash(`Order #${res.order.orderNumber} submitted.`);
    } catch (e) {
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Unable to submit order.";
      setFlash(msg);
    } finally {
      setSubmitting(false);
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
      await refreshReceipt(guestToken);
    } catch (e) {
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? "Could not request payment.";
      setFlash(msg);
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
              <li key={line.menuItemId}>
                <span>
                  {line.quantity} × {line.name}
                </span>
                <span>
                  {(Number(line.price) * line.quantity).toFixed(2)}{" "}
                  {receipt?.currency ?? ""}
                </span>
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

          {receipt.lines.length === 0 ? (
            <p className="muted">
              Nothing ordered yet. Pick items above when you're ready.
            </p>
          ) : (
            <>
              <ul className="receipt-lines">
                {receipt.lines.map((line) => (
                  <li key={line.orderItemId}>
                    <span className="line-name">
                      {line.quantity} × {line.name}
                      <span className="muted small"> · #{line.orderNumber}</span>
                    </span>
                    <span className="line-total">
                      {line.lineTotal} {receipt.currency}
                    </span>
                  </li>
                ))}
              </ul>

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
