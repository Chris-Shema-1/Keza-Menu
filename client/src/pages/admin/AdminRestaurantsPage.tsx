import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Search } from "lucide-react";
import axios from "axios";

import { adminApi } from "../../services/adminApi";

interface RestaurantRow {
  id: string;
  name: string;
  slug: string;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  createdAt: string;
  manager: { email: string; name: string } | null;
}

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function AdminRestaurantsPage() {
  const [rows, setRows] = useState<RestaurantRow[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const res = await adminApi.get<{ restaurants: RestaurantRow[] }>(
        "/api/admin/restaurants",
      );
      setRows(res.data.restaurants);
    } catch {
      setError("Unable to load restaurants");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) || r.slug.toLowerCase().includes(q),
    );
  }, [rows, query]);

  async function toggleStatus(r: RestaurantRow) {
    const nextActive = !r.isActive;
    const confirmed = window.confirm(
      nextActive
        ? `Bring ${r.name} back online? Managers, waiters and chefs will be able to sign in again`
        : `Take ${r.name} offline? Sign-in and QR access stop immediately; historical orders stay intact`,
    );
    if (!confirmed) return;
    setBusyId(r.id);
    try {
      await adminApi.patch(`/api/admin/restaurants/${r.id}/status`, {
        isActive: nextActive,
      });
      await load();
    } catch (err) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.message : null;
      alert(msg ?? "Unable to update status");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="admin-page">
      <header className="admin-page-header">
        <div>
          <h1>Restaurants</h1>
          <p>Add a restaurant, assign its first manager, or take one offline without deleting its data</p>
        </div>
        <Link to="/admin/restaurants/new" className="btn btn-primary">
          <Plus size={14} /> Add restaurant
        </Link>
      </header>

      <div>
        <div className="admin-toolbar">
          <label className="admin-search">
            <Search size={14} />
            <input
              type="search"
              placeholder="Search name or URL"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search restaurants"
            />
          </label>
        </div>

        {error && <div className="form-alert">{error}</div>}

        {loading ? (
          <div className="screen-loader">Loading</div>
        ) : filtered.length === 0 ? (
          <div className="admin-panel-empty">
            {query ? "No match" : "No restaurants yet"}
          </div>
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
                  <th className="col-right" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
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
                    <td className="col-right">
                      <button
                        type="button"
                        className="row-action"
                        onClick={() => toggleStatus(r)}
                        disabled={busyId === r.id}
                      >
                        {r.isActive ? "Take offline" : "Bring online"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
