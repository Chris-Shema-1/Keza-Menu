import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Power, PowerOff, Search } from "lucide-react";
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
      const res = await adminApi.get<{ restaurants: RestaurantRow[] }>("/api/admin/restaurants");
      setRows(res.data.restaurants);
    } catch {
      setError("Unable to load restaurants.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      r.name.toLowerCase().includes(q) || r.slug.toLowerCase().includes(q),
    );
  }, [rows, query]);

  async function toggleStatus(r: RestaurantRow) {
    const nextActive = !r.isActive;
    const confirmed = window.confirm(
      nextActive
        ? `Reactivate ${r.name}? Managers, waiters and chefs will be able to sign in again.`
        : `Deactivate ${r.name}? Logins and QR access will stop immediately. Historical data stays intact.`,
    );
    if (!confirmed) return;
    setBusyId(r.id);
    try {
      await adminApi.patch(`/api/admin/restaurants/${r.id}/status`, { isActive: nextActive });
      await load();
    } catch (err) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.message : null;
      alert(msg ?? "Unable to update status.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="dashboard-page">
      <header className="page-header">
        <div>
          <span className="eyebrow">PLATFORM</span>
          <h1>Restaurants</h1>
          <p className="page-sub">
            Create new restaurants, assign their first manager, or take one offline.
          </p>
        </div>
        <Link to="/admin/restaurants/new" className="btn btn-primary">
          <Plus size={16} /> New restaurant
        </Link>
      </header>

      <div className="toolbar">
        <div className="toolbar-search">
          <Search size={14} />
          <input
            type="search"
            placeholder="Search by name or slug"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {error && <div className="form-alert">{error}</div>}

      {loading ? (
        <div className="screen-loader">Loading…</div>
      ) : filtered.length === 0 ? (
        <div className="panel-empty">
          {query ? "No match." : "No restaurants yet."}
        </div>
      ) : (
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Slug</th>
              <th>Manager</th>
              <th>Status</th>
              <th>Created</th>
              <th style={{ textAlign: "right" }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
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
                <td style={{ textAlign: "right" }}>
                  <button
                    type="button"
                    className={r.isActive ? "btn btn-ghost btn-sm" : "btn btn-primary btn-sm"}
                    onClick={() => toggleStatus(r)}
                    disabled={busyId === r.id}
                    title={r.isActive ? "Deactivate" : "Reactivate"}
                  >
                    {r.isActive ? <PowerOff size={13} /> : <Power size={13} />}
                    {r.isActive ? " Deactivate" : " Reactivate"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
