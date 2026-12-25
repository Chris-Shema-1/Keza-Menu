import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Plus } from "lucide-react";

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

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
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
        if (alive) setError("Unable to load the overview");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (loading) return <div className="screen-loader">Loading</div>;
  if (error) return <div className="form-alert">{error}</div>;

  const recent = rows.slice(0, 5);

  return (
    <div className="admin-page">
      <header className="admin-page-header">
        <div>
          <h1>Overview</h1>
          <p>Every restaurant on Keza-Menu, and whether its managers can sign in today</p>
        </div>
        <Link to="/admin/restaurants/new" className="btn btn-primary">
          <Plus size={14} /> Add restaurant
        </Link>
      </header>

      <section className="admin-totals" aria-label="Totals">
        <div className="admin-total">
          <span className="admin-total-label">Restaurants</span>
          <span className="admin-total-figure">{stats?.total ?? 0}</span>
        </div>
        <div className="admin-total">
          <span className="admin-total-label">Active</span>
          <span className="admin-total-figure">{stats?.active ?? 0}</span>
        </div>
        <div className="admin-total">
          <span className="admin-total-label">Offline</span>
          <span className="admin-total-figure">{stats?.inactive ?? 0}</span>
        </div>
      </section>

      <section>
        <header className="admin-panel-header">
          <h2>Recently added</h2>
          <Link to="/admin/restaurants" className="admin-panel-link">
            All restaurants <ArrowUpRight size={13} />
          </Link>
        </header>

        {recent.length === 0 ? (
          <p className="admin-panel-empty">No restaurants yet</p>
        ) : (
          <div className="admin-roster-wrap">
            <table className="admin-roster">
              <thead>
                <tr>
                  <th>Restaurant</th>
                  <th>URL</th>
                  <th>Manager</th>
                  <th>Status</th>
                  <th className="col-right">Added</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((r) => (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td>
                      <span className="slug-token">
                        <span className="slug-prefix">/r/</span>
                        <span className="slug-body">{r.slug}</span>
                      </span>
                    </td>
                    <td>{r.manager?.email ?? "—"}</td>
                    <td>
                      <span className={`status-mark ${r.isActive ? "" : "is-off"}`}>
                        {r.isActive ? "Active" : "Offline"}
                      </span>
                    </td>
                    <td className="col-right col-num">{formatDate(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
