import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, Store, Utensils, Table2, Users, Receipt, Activity } from "lucide-react";
import { Link, useParams } from "react-router-dom";

import PageHeader from "../../components/ui/PageHeader";
import { fetchOverview } from "../../services/management.service";
import type { OverviewResponse } from "../../types/management";

export default function DashboardPage() {
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const params = useParams<{ slug: string }>();
  const base = `/r/${params.slug}/manager`;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchOverview();
      setOverview(data);
    } catch {
      setError("Unable to load dashboard. Please retry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = overview?.stats;

  return (
    <div>
      <PageHeader
        eyebrow="YOUR WORKSPACE"
        title="Overview"
        description="A quick read on what's live, who's working, and which tables are in service right now."
      />

      {error && (
        <div className="form-alert">
          {error}
          <button className="text-link" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}

      <section className="welcome-section">
        <span className="eyebrow">RESTAURANT</span>
        <h2>
          {loading
            ? "Loading…"
            : overview?.restaurant.name ?? "Restaurant"}
        </h2>
        <Link to={`${base}/profile`} className="text-link">
          Manage profile <ArrowUpRight size={16} />
        </Link>
      </section>

      <section className="stat-grid">
        <StatCard
          to={`${base}/menu`}
          icon={<Utensils size={18} />}
          label="Menu items"
          value={stats?.totalMenuItems}
          subvalue={stats ? `${stats.availableMenuItems} available` : undefined}
          loading={loading}
        />
        <StatCard
          to={`${base}/categories`}
          icon={<Activity size={18} />}
          label="Categories"
          value={stats?.totalCategories}
          loading={loading}
        />
        <StatCard
          to={`${base}/tables`}
          icon={<Table2 size={18} />}
          label="Dining tables"
          value={stats?.totalTables}
          subvalue={stats ? `${stats.activeTables} active` : undefined}
          loading={loading}
        />
        <StatCard
          to={`${base}/staff`}
          icon={<Users size={18} />}
          label="Staff"
          value={stats?.totalStaff}
          subvalue={
            stats
              ? Object.entries(stats.staffByRole)
                  .map(([r, n]) => `${n} ${r.toLowerCase()}`)
                  .join(" · ")
              : undefined
          }
          loading={loading}
        />
        <StatCard
          icon={<Store size={18} />}
          label="Open table sessions"
          value={stats?.openSessions}
          loading={loading}
        />
        <StatCard
          icon={<Receipt size={18} />}
          label="Pending payment requests"
          value={stats?.pendingPaymentRequests}
          loading={loading}
        />
      </section>

      <section className="recent-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">RECENT ORDERS</span>
            <h2>Latest activity</h2>
          </div>
        </div>

        {loading ? (
          <p className="muted">Loading…</p>
        ) : !overview?.recentOrders.length ? (
          <div className="empty-card">
            <p>No orders yet. Share a table QR code to receive your first one.</p>
          </div>
        ) : (
          <ul className="recent-orders">
            {overview.recentOrders.map((o) => (
              <li key={o.id}>
                <div>
                  <strong>Order #{o.orderNumber}</strong>
                  <span className="muted small"> · {o.tableName}</span>
                </div>
                <div className="row-end">
                  <span className={`pill pill-${o.status.toLowerCase()}`}>
                    {o.status.replace("_", " ")}
                  </span>
                  <span className="muted small">
                    {new Date(o.createdAt).toLocaleString()}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  subvalue,
  to,
  loading,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | undefined;
  subvalue?: string;
  to?: string;
  loading?: boolean;
}) {
  const content = (
    <>
      <div className="stat-icon">{icon}</div>
      <div className="stat-body">
        <span className="stat-label">{label}</span>
        <span className="stat-value">
          {loading ? "—" : (value ?? 0)}
        </span>
        {subvalue && <span className="muted small">{subvalue}</span>}
      </div>
      {to && <ArrowUpRight size={16} className="stat-link" />}
    </>
  );
  return to ? (
    <Link to={to} className="stat-card">
      {content}
    </Link>
  ) : (
    <div className="stat-card">{content}</div>
  );
}
