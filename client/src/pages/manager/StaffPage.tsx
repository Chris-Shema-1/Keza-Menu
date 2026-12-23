import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Plus, UserCheck, UserX, Save, X, Search } from "lucide-react";

import Button from "../../components/ui/Button";
import PageHeader from "../../components/ui/PageHeader";
import { useAuth } from "../../contexts/AuthContext";
import {
  createStaff,
  fetchStaff,
  updateStaffRole,
  updateStaffStatus,
} from "../../services/management.service";
import type { ManagerStaff } from "../../types/management";

function extractError(err: unknown, fallback: string) {
  const r = err as { response?: { data?: { message?: string } } };
  return r?.response?.data?.message ?? fallback;
}

export default function StaffPage() {
  const { user } = useAuth();
  const [staff, setStaff] = useState<ManagerStaff[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"" | "WAITER" | "CHEF" | "MANAGER">("");
  const [statusFilter, setStatusFilter] = useState<"" | "active" | "inactive">("");
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "WAITER" as "WAITER" | "CHEF",
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [flash, setFlash] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await fetchStaff();
      setStaff(rows);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    return staff.filter((s) => {
      if (roleFilter && s.role !== roleFilter) return false;
      if (statusFilter === "active" && !s.isActive) return false;
      if (statusFilter === "inactive" && s.isActive) return false;
      if (search) {
        const q = search.toLowerCase();
        if (
          !s.name.toLowerCase().includes(q) &&
          !s.email.toLowerCase().includes(q)
        )
          return false;
      }
      return true;
    });
  }, [staff, roleFilter, statusFilter, search]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      await createStaff({
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        role: form.role,
      });
      setFlash(`Created ${form.role.toLowerCase()} account for ${form.name}.`);
      setFormOpen(false);
      setForm({ name: "", email: "", password: "", role: "WAITER" });
      await load();
    } catch (err) {
      setFormError(extractError(err, "Unable to create account."));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (s: ManagerStaff) => {
    if (s.id === user?.id) {
      setFlash("You can't change your own status.");
      return;
    }
    const verb = s.isActive ? "Deactivate" : "Reactivate";
    if (
      !window.confirm(
        `${verb} ${s.name}? ${s.isActive ? "They'll lose access immediately." : "They'll be able to sign in again."}`,
      )
    )
      return;
    try {
      await updateStaffStatus(s.id, !s.isActive);
      setFlash(`${s.name} ${s.isActive ? "deactivated" : "reactivated"}.`);
      await load();
    } catch (err) {
      setFlash(extractError(err, "Unable to update status."));
    }
  };

  const changeRole = async (s: ManagerStaff, role: "WAITER" | "CHEF") => {
    if (s.role === role) return;
    if (!window.confirm(`Change ${s.name}'s role to ${role}?`)) return;
    try {
      await updateStaffRole(s.id, role);
      setFlash(`${s.name} is now a ${role.toLowerCase()}.`);
      await load();
    } catch (err) {
      setFlash(extractError(err, "Unable to change role."));
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="PEOPLE"
        title="Staff"
        description="Create accounts for your waiters and chefs. They sign in at the same restaurant URL you use."
        actions={<Button onClick={() => setFormOpen(true)}><Plus size={16} /> New staff</Button>}
      />

      {flash && <div className="form-success">{flash}</div>}

      <div className="filters-row">
        <label className="search-input">
          <Search size={15} />
          <input
            placeholder="Search by name or email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value as typeof roleFilter)}
        >
          <option value="">All roles</option>
          <option value="MANAGER">Managers</option>
          <option value="WAITER">Waiters</option>
          <option value="CHEF">Chefs</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Deactivated</option>
        </select>
      </div>

      {loading ? (
        <p className="muted">Loading…</p>
      ) : filtered.length === 0 ? (
        <div className="empty-card">
          <p>No staff members match the current filters.</p>
        </div>
      ) : (
        <div className="menu-table-wrap">
          <table className="menu-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Created</th>
                <th aria-label="actions"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.name}</strong>{s.id === user?.id && <span className="muted small"> · you</span>}</td>
                  <td>{s.email}</td>
                  <td>
                    {s.role === "MANAGER" ? (
                      <span className="pill pill-acknowledged">MANAGER</span>
                    ) : (
                      <select
                        value={s.role}
                        onChange={(e) =>
                          void changeRole(s, e.target.value as "WAITER" | "CHEF")
                        }
                        disabled={!s.isActive}
                      >
                        <option value="WAITER">WAITER</option>
                        <option value="CHEF">CHEF</option>
                      </select>
                    )}
                  </td>
                  <td>
                    <span className={`pill ${s.isActive ? "pill-paid" : "pill-cancelled"}`}>
                      {s.isActive ? "Active" : "Deactivated"}
                    </span>
                  </td>
                  <td className="muted small">
                    {new Date(s.createdAt).toLocaleDateString()}
                  </td>
                  <td>
                    {s.id !== user?.id && (
                      <button
                        className="icon-button"
                        onClick={() => void toggleActive(s)}
                        aria-label={s.isActive ? "Deactivate" : "Reactivate"}
                        title={s.isActive ? "Deactivate" : "Reactivate"}
                      >
                        {s.isActive ? <UserX size={16} /> : <UserCheck size={16} />}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {formOpen && (
        <div className="modal-backdrop" onClick={() => setFormOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <header className="modal-head">
              <h2>New staff account</h2>
              <button
                className="icon-button"
                onClick={() => setFormOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </header>
            <form onSubmit={submit} className="modal-form">
              <label className="field">
                <span>Full name</span>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                  minLength={2}
                  maxLength={100}
                  autoFocus
                />
              </label>
              <label className="field">
                <span>Email</span>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                  maxLength={255}
                />
              </label>
              <label className="field">
                <span>Temporary password (minimum 10 characters)</span>
                <input
                  type="text"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  required
                  minLength={10}
                  maxLength={128}
                />
                <small className="muted">
                  Share this password with the staff member privately. They can change it after signing in.
                </small>
              </label>
              <label className="field">
                <span>Role</span>
                <select
                  value={form.role}
                  onChange={(e) =>
                    setForm({ ...form, role: e.target.value as "WAITER" | "CHEF" })
                  }
                >
                  <option value="WAITER">Waiter</option>
                  <option value="CHEF">Chef</option>
                </select>
              </label>
              {formError && <div className="form-alert">{formError}</div>}
              <div className="modal-actions">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setFormOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" loading={saving}>
                  <Save size={15} /> Create
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
