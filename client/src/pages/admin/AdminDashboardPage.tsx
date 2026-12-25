import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Store } from "lucide-react";

import { adminApi } from "../../services/adminApi";

interface RestaurantRow {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  createdAt: string;
  manager: { email: string; name: string } | null;
}

interface Stats {
  total: number;
  active: number;
  inactive: number;
}

export default function AdminDashboardPage() {
  const [rows, setRows] = useState<RestaurantRow[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await adminApi.get<{ restaurants: RestaurantRow[]; stats: Stats }>(
          "/api/admin/restaurants",
        );
        if (!alive) return;
        setRows(res.data.restaurants);
        setStats(res.data.stats);
      } catch {
        if (alive) setError("Unable to load dashboard.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const recent = rows.slice(0, 5);

  if (loading) return <div className="screen-loader">Loading…</div>;
  if (error) return <div className="form-alert">{error}</div>;

  return (
    <div className="dashboard-page">
      <header className="page-header">
        <div>
          <span className="eyebrow">PLATFORM</span>
          <h1>Overview</h1>
        </div>
        <Link to="/admin/restaurants/new" className="btn btn-primary">
          <Store size={16} /> New restaurant
        </Link>
      </header>

      <section className="stat-grid">
        <div className="stat-card">
          <span className="stat-label">Total restaurants</span>
          <span className="stat-value">{stats?.total ?? 0}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Active</span>
          <span className="stat-value">{stats?.active ?? 0}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Inactive</span>
          <span className="stat-value">{stats?.inactive ?? 0}</span>
        </div>
      </section>

      <section className="panel">
        <header className="panel-header">
          <h2>Recently created</h2>
          <Link to="/admin/restaurants" className="panel-link">
            View all <ArrowUpRight size={14} />
          </Link>
        </header>
        {recent.length === 0 ? (
          <p className="panel-empty">No restaurants yet. Create one to get started.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Slug</th>
                <th>Manager</th>
                <th>Status</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((r) => (
                <tr key={r.id}>
                  <td>{r.name}</td>
                  <td><code>{r.slug}</code></td>
                  <td>{r.manager?.email ?? "—"}</td>
                  <td>
                    <span className={`status-pill ${r.isActive ? "status-ok" : "status-off"}`}>
                      {r.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td>{new Date(r.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
