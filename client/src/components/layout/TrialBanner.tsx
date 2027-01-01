import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getBillingStatus, type BillingSummary } from "../../services/billing.service";

/**
 * Thin banner across the top of the manager layout. Shows only when action is needed:
 *  - TRIALING with <= 5 days left
 *  - PAST_DUE (any)
 *  - CANCELLED / entitled = false
 * Stays quiet otherwise.
 */
export default function TrialBanner() {
  const [billing, setBilling] = useState<BillingSummary | null>(null);
  const params = useParams<{ slug: string }>();

  useEffect(() => {
    let cancelled = false;
    getBillingStatus()
      .then((b) => {
        if (!cancelled) setBilling(b);
      })
      .catch(() => {
        /* silent — billing isn't critical to page render */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!billing) return null;
  const base = `/r/${params.slug}/manager`;

  const show =
    (billing.reason === "trial" && (billing.daysLeft ?? 99) <= 5) ||
    billing.reason === "past_due_grace" ||
    billing.reason === "lapsed" ||
    billing.reason === "none";

  if (!show) return null;

  const tone =
    billing.reason === "trial" ? "banner-muted" : "banner-warn";

  const copy =
    billing.reason === "trial"
      ? `Trial ends in ${billing.daysLeft ?? 0} day${billing.daysLeft === 1 ? "" : "s"}. Subscribe for $0.10/month to keep the manager tools open.`
      : billing.reason === "past_due_grace"
        ? "Payment past due. Settle the renewal to stay active."
        : "Subscription lapsed. Menu, tables and staff changes are blocked until you subscribe.";

  return (
    <div className={`topbanner ${tone}`} role="status">
      <span>{copy}</span>
      <Link to={`${base}/billing`} className="text-link">
        Open billing
      </Link>
    </div>
  );
}
