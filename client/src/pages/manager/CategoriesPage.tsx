import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Plus, Pencil, Trash2, Save, X } from "lucide-react";

import Button from "../../components/ui/Button";
import PageHeader from "../../components/ui/PageHeader";
import {
  createCategory,
  deleteCategory,
  fetchCategories,
  updateCategory,
} from "../../services/management.service";
import type { ManagerCategory } from "../../types/management";

interface FormState {
  id: string | null;
  name: string;
  description: string;
  isActive: boolean;
}

const emptyForm: FormState = { id: null, name: "", description: "", isActive: true };

function extractError(err: unknown, fallback: string) {
  const r = err as { response?: { data?: { message?: string } } };
  return r?.response?.data?.message ?? fallback;
}

export default function CategoriesPage() {
  const [categories, setCategories] = useState<ManagerCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [flash, setFlash] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const rows = await fetchCategories(true);
      setCategories(rows);
    } catch (e) {
      setLoadError(extractError(e, "Unable to load categories."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setForm(emptyForm);
    setFormError("");
    setFormOpen(true);
  };

  const openEdit = (c: ManagerCategory) => {
    setForm({
      id: c.id,
      name: c.name,
      description: c.description ?? "",
      isActive: c.isActive,
    });
    setFormError("");
    setFormOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      if (form.id) {
        await updateCategory(form.id, {
          name: form.name.trim(),
          description: form.description.trim() || null,
          isActive: form.isActive,
        });
        setFlash(`Updated "${form.name}".`);
      } else {
        await createCategory({
          name: form.name.trim(),
          description: form.description.trim() || null,
          isActive: form.isActive,
        });
        setFlash(`Created "${form.name}".`);
      }
      setFormOpen(false);
      await load();
    } catch (err) {
      setFormError(extractError(err, "Unable to save category."));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (c: ManagerCategory) => {
    if (
      !window.confirm(
        `Delete category "${c.name}"? This can't be undone.`,
      )
    )
      return;
    try {
      await deleteCategory(c.id);
      setFlash(`Deleted "${c.name}".`);
      await load();
    } catch (err) {
      setFlash(
        extractError(
          err,
          "Unable to delete. Categories with menu items can't be removed.",
        ),
      );
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="MENU"
        title="Categories"
        description="Organize your menu into sections that customers see when they scan a QR code."
        actions={<Button onClick={openCreate}><Plus size={16} /> New category</Button>}
      />

      {flash && <div className="form-success">{flash}</div>}
      {loadError && <div className="form-alert">{loadError}</div>}

      {loading ? (
        <p className="muted">Loading…</p>
      ) : categories.length === 0 ? (
        <div className="empty-card">
          <p>No categories yet. Create your first one to start building the menu.</p>
        </div>
      ) : (
        <ul className="category-list">
          {categories.map((c) => (
            <li key={c.id} className="category-row">
              <div>
                <div className="category-title">
                  <strong>{c.name}</strong>
                  {!c.isActive && <span className="pill pill-cancelled">Hidden</span>}
                </div>
                {c.description && <p className="muted small">{c.description}</p>}
                <span className="muted small">
                  {c.menuItemCount ?? 0} menu item{(c.menuItemCount ?? 0) === 1 ? "" : "s"}
                </span>
              </div>
              <div className="row-actions">
                <button
                  className="icon-button"
                  onClick={() => openEdit(c)}
                  aria-label={`Edit ${c.name}`}
                >
                  <Pencil size={16} />
                </button>
                <button
                  className="icon-button"
                  onClick={() => void remove(c)}
                  aria-label={`Delete ${c.name}`}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {formOpen && (
        <div className="modal-backdrop" onClick={() => setFormOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <header className="modal-head">
              <h2>{form.id ? "Edit category" : "New category"}</h2>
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
                <span>Name</span>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                  minLength={2}
                  maxLength={60}
                  autoFocus
                />
              </label>
              <label className="field">
                <span>Description (optional)</span>
                <textarea
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  maxLength={500}
                  rows={3}
                />
              </label>
              <label className="field-checkbox">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) =>
                    setForm({ ...form, isActive: e.target.checked })
                  }
                />
                <span>Visible on the menu</span>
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
                  <Save size={15} /> Save
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
