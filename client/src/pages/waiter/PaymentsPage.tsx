import { useCallback, useEffect, useMemo, useState } from "react";
import { Receipt, RefreshCw, CheckCircle2 } from "lucide-react";

import Button from "../../components/ui/Button";
import type {
  PaymentMethod,
  PaymentRequestListItem,
  Receipt as ReceiptType,
} from "../../types/payment";
import {
  acknowledgePaymentRequest,
  confirmPayment,
  getPaymentRequest,
  listPaymentRequests,
} from "../../services/payment.service";
import { useSocket, useSocketEvent, useDebouncedRefetch } from "../../contexts/SocketContext";

const METHODS: Array<{ value: PaymentMethod; label: string }> = [
  { value: "CASH", label: "Cash" },
  { value: "MOBILE_MONEY", label: "Mobile money" },
  { value: "CARD", label: "Card" },
  { value: "OTHER", label: "Other" },
];

export default function PaymentsPage() {
  const [requests, setRequests] = useState<PaymentRequestListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<ReceiptType | null>(null);
  const [activeRequest, setActiveRequest] =
    useState<PaymentRequestListItem | null>(null);
  const [amountInput, setAmountInput] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [submitting, setSubmitting] = useState(false);
  const [flash, setFlash] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await listPaymentRequests();
      setRequests(rows);
    } finally {
      setLoading(false);
    }
  }, []);

  const refetch = useDebouncedRefetch(loadRequests, 250);
  const { socket } = useSocket();

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    if (!socket) return;
    const onConnect = () => refetch();
    socket.on("connect", onConnect);
    return () => {
      socket.off("connect", onConnect);
    };
  }, [socket, refetch]);

  useSocketEvent("payment:new-request", refetch);
  useSocketEvent("payment:request-updated", refetch);

  const openRequest = useCallback(async (id: string) => {
    setActiveId(id);
    setFlash(null);
    setActiveReceipt(null);
    setActiveRequest(null);
    try {
      const { request, receipt } = await getPaymentRequest(id);
      setActiveRequest(request);
      setActiveReceipt(receipt);
      setAmountInput(receipt.outstanding);
    } catch {
      setFlash({ kind: "error", text: "Unable to load request." });
    }
  }, []);

  const acknowledge = async () => {
    if (!activeId) return;
    try {
      await acknowledgePaymentRequest(activeId);
      await loadRequests();
      await openRequest(activeId);
      setFlash({ kind: "success", text: "Request acknowledged." });
    } catch {
      setFlash({
        kind: "error",
        text: "Could not acknowledge — it may already be acknowledged.",
      });
    }
  };

  const confirm = async () => {
    if (!activeId) return;
    setSubmitting(true);
    setFlash(null);
    try {
      const res = await confirmPayment(activeId, amountInput, method);
      setActiveReceipt(res.receipt);
      setFlash({
        kind: "success",
        text: res.sessionFullyPaid
          ? "Fully paid. Receipt marked PAID."
          : `Partial payment recorded. Outstanding ${res.receipt.outstanding} ${res.receipt.currency}.`,
      });
      await loadRequests();
      // Keep the active drawer open so the waiter sees the updated receipt.
      const updated = await getPaymentRequest(activeId).catch(() => null);
      if (updated) {
        setActiveRequest(updated.request);
        setActiveReceipt(updated.receipt);
        setAmountInput(updated.receipt.outstanding);
      }
    } catch (error) {
      const message =
        (error as { response?: { data?: { message?: string } } })?.response
          ?.data?.message ?? "Unable to confirm payment.";
      setFlash({ kind: "error", text: message });
    } finally {
      setSubmitting(false);
    }
  };

  const openRequests = useMemo(
    () => requests.filter((r) => r.status === "PENDING" || r.status === "ACKNOWLEDGED"),
    [requests],
  );
  const closedRequests = useMemo(
    () => requests.filter((r) => r.status === "FULFILLED" || r.status === "CANCELLED"),
    [requests],
  );

  return (
    <div className="waiter-payments">
      <header className="page-header">
        <div>
          <span className="eyebrow">SERVICE FLOOR</span>
          <h1>Payment requests</h1>
          <p className="page-subtitle">
            Guests tap Request Payment at their table. Confirm here once money
            has been received.
          </p>
        </div>
        <button
          className="icon-button"
          onClick={() => void loadRequests()}
          aria-label="Refresh"
          title="Refresh"
        >
          <RefreshCw size={18} />
        </button>
      </header>

      <div className="payments-layout">
        <section className="payments-list">
          <h2 className="section-title">Open ({openRequests.length})</h2>

          {loading && openRequests.length === 0 ? (
            <p className="muted">Loading…</p>
          ) : openRequests.length === 0 ? (
            <div className="empty-card">
              <Receipt size={22} />
              <p>No open requests right now.</p>
            </div>
          ) : (
            <ul className="payment-cards">
              {openRequests.map((r) => (
                <li key={r.id}>
                  <button
                    className={`payment-card ${activeId === r.id ? "active" : ""}`}
                    onClick={() => void openRequest(r.id)}
                  >
                    <div className="payment-card-head">
                      <strong>{r.tableName}</strong>
                      <span className={`pill pill-${r.status.toLowerCase()}`}>
                        {r.status}
                      </span>
                    </div>
                    <div className="payment-card-amount">
                      {r.amountDue}{" "}
                      <span className="muted">
                        {activeReceipt?.currency ?? ""}
                      </span>
                    </div>
                    <div className="muted small">
                      {new Date(r.createdAt).toLocaleString()}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <h2 className="section-title">Recent</h2>
          {closedRequests.length === 0 ? (
            <p className="muted">Nothing closed yet.</p>
          ) : (
            <ul className="payment-cards">
              {closedRequests.slice(0, 10).map((r) => (
                <li key={r.id}>
                  <button
                    className={`payment-card ${activeId === r.id ? "active" : ""}`}
                    onClick={() => void openRequest(r.id)}
                  >
                    <div className="payment-card-head">
                      <strong>{r.tableName}</strong>
                      <span className={`pill pill-${r.status.toLowerCase()}`}>
                        {r.status}
                      </span>
                    </div>
                    <div className="payment-card-amount">{r.amountDue}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="payment-detail">
          {!activeId ? (
            <div className="empty-card">
              <Receipt size={22} />
              <p>Select a request to see its receipt.</p>
            </div>
          ) : !activeReceipt || !activeRequest ? (
            <p className="muted">Loading receipt…</p>
          ) : (
            <>
              <header className="detail-head">
                <div>
                  <span className="eyebrow">{activeReceipt.table.name}</span>
                  <h2>Receipt</h2>
                </div>
                <span className={`pill pill-${activeRequest.status.toLowerCase()}`}>
                  {activeRequest.status}
                </span>
              </header>

              <ul className="receipt-lines">
                {activeReceipt.lines.map((line) => (
                  <li key={line.orderItemId}>
                    <span className="line-name">
                      {line.quantity} × {line.name}
                      <span className="muted small"> · order #{line.orderNumber}</span>
                    </span>
                    <span className="line-total">
                      {line.lineTotal} {activeReceipt.currency}
                    </span>
                  </li>
                ))}
              </ul>

              <dl className="receipt-totals">
                <div>
                  <dt>Subtotal</dt>
                  <dd>
                    {activeReceipt.subtotal} {activeReceipt.currency}
                  </dd>
                </div>
                <div>
                  <dt>Paid so far</dt>
                  <dd>
                    {activeReceipt.totalPaid} {activeReceipt.currency}
                  </dd>
                </div>
                <div className="outstanding">
                  <dt>Outstanding</dt>
                  <dd>
                    {activeReceipt.outstanding} {activeReceipt.currency}
                  </dd>
                </div>
              </dl>

              {flash && (
                <div
                  className={
                    flash.kind === "success" ? "form-success" : "form-alert"
                  }
                >
                  {flash.text}
                </div>
              )}

              {activeRequest.status === "FULFILLED" ||
              activeRequest.status === "CANCELLED" ||
              activeReceipt.computedPaymentStatus === "PAID" ? (
                <div className="form-success">
                  <CheckCircle2 size={16} /> This receipt is settled.
                </div>
              ) : (
                <div className="confirm-form">
                  {activeRequest.status === "PENDING" && (
                    <Button variant="secondary" onClick={() => void acknowledge()}>
                      Acknowledge
                    </Button>
                  )}

                  <label className="field">
                    <span>Amount received</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={amountInput}
                      onChange={(e) => setAmountInput(e.target.value)}
                      placeholder={activeReceipt.outstanding}
                    />
                  </label>

                  <label className="field">
                    <span>Method</span>
                    <select
                      value={method}
                      onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                    >
                      {METHODS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <Button loading={submitting} onClick={() => void confirm()}>
                    Confirm payment
                  </Button>
                </div>
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
