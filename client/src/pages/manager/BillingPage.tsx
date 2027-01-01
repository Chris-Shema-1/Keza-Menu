import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import PageHeader from "../../components/ui/PageHeader";
import Button from "../../components/ui/Button";
import {
  getBillingStatus,
  startCheckout,
  type BillingSummary,
} from "../../services/billing.service";

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return dateFmt.format(d);
}

function stateCopy(b: BillingSummary): { title: string; detail: string } {
  switch (b.reason) {
    case "trial":
      return {
        title: `Trial — ${b.daysLeft ?? 0} day${b.daysLeft === 1 ? "" : "s"} left`,
        detail: `Trial ends ${formatDate(b.trialEndsAt)}. Subscribe before then to keep the manager tools open.`,
      };
    case "active":
      return {
        title: "Active",
        detail: `Renews ${formatDate(b.currentPeriodEnd)}.`,
      };
    case "past_due_grace":
      return {
        title: "Payment past due",
        detail: `Grace period until service is paused. Settle the balance to stay active.`,
      };
    case "lapsed":
      return {
        title: "Subscription lapsed",
        detail: "Restaurant reads stay open, but menu, tables and staff changes are blocked until a subscription is active.",
      };
    case "none":
    default:
      return {
        title: "No subscription",
        detail: "Start a $0.10/month subscription to keep the manager tools available after the trial.",
      };
  }
}

export default function BillingPage() {
  const [params] = useSearchParams();
  const [billing, setBilling] = useState<BillingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const checkoutBanner = params.get("checkout");

  useEffect(() => {
    let cancelled = false;
    getBillingStatus()
      .then((b) => {
        if (!cancelled) setBilling(b);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load billing. Try again shortly.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubscribe() {
    setStarting(true);
    setError("");
    try {
      const url = await startCheckout();
      window.open(url, "_blank", "noopener,noreferrer");
    } catch {
      setError("Could not start checkout. Make sure billing is configured on the server.");
    } finally {
      setStarting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Billing"
        description="Subscription and renewal."
      />

      {checkoutBanner === "success" && (
        <div className="banner banner-ok" role="status">
          Thanks — your payment is being confirmed. This page updates once the provider's webhook arrives.
        </div>
      )}
      {checkoutBanner === "cancelled" && (
        <div className="banner banner-muted" role="status">
          Checkout cancelled. Nothing was charged.
        </div>
      )}

      {loading ? (
        <p className="muted">Loading…</p>
      ) : !billing ? (
        <p className="muted">{error || "No data."}</p>
      ) : (
        <div className="billing-panel">
          <div className="billing-figure">
            <span className="billing-figure-label">Plan</span>
            <span className="billing-figure-value">$0.10<span className="billing-figure-unit">/mo</span></span>
            <span className="billing-figure-meta">Keza-Menu standard</span>
          </div>

          <div className="billing-state">
            <div className="billing-state-title">{stateCopy(billing).title}</div>
            <p className="billing-state-detail">{stateCopy(billing).detail}</p>

            <dl className="billing-facts">
              <div>
                <dt>Status</dt>
                <dd>{billing.status.toLowerCase().replace("_", " ")}</dd>
              </div>
              <div>
                <dt>Trial ends</dt>
                <dd>{formatDate(billing.trialEndsAt)}</dd>
              </div>
              <div>
                <dt>Next renewal</dt>
                <dd>{formatDate(billing.currentPeriodEnd)}</dd>
              </div>
              <div>
                <dt>Subscription</dt>
                <dd className="mono">{billing.subscriptionId ?? "—"}</dd>
              </div>
            </dl>

            <div className="billing-actions">
              <Button onClick={handleSubscribe} disabled={starting}>
                {billing.status === "ACTIVE"
                  ? "Manage subscription"
                  : starting
                    ? "Opening checkout…"
                    : "Subscribe for $0.10/month"}
              </Button>
              {error && <p className="error" role="alert">{error}</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
