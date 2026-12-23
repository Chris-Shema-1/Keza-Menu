import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Plus, Pencil, Trash2, X, Save, Search } from "lucide-react";

import Button from "../../components/ui/Button";
import PageHeader from "../../components/ui/PageHeader";
import {
  createMenuItem,
  deleteMenuItem,
  fetchCategories,
  fetchMenuItems,
  updateMenuItem,
} from "../../services/management.service";
import type {
  ItemType,
  ManagerCategory,
  ManagerMenuItem,
} from "../../types/management";

interface FormState {
  id: string | null;
  categoryId: string;
  name: string;
  description: string;
  price: string;
  imageUrl: string;
  type: ItemType;
  isAvailable: boolean;
}

const emptyForm: FormState = {
  id: null,
  categoryId: "",
  name: "",
  description: "",
  price: "",
  imageUrl: "",
  type: "FOOD",
  isAvailable: true,
};

function extractError(err: unknown, fallback: string) {
  const r = err as { response?: { data?: { message?: string } } };
  return r?.response?.data?.message ?? fallback;
}

export default function MenuPage() {
  const [items, setItems] = useState<ManagerMenuItem[]>([]);
  const [categories, setCategories] = useState<ManagerCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterAvailable, setFilterAvailable] = useState<"" | "true" | "false">("");
  const [filterType, setFilterType] = useState<"" | ItemType>("");
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [flash, setFlash] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [its, cats] = await Promise.all([
        fetchMenuItems({
          q: search || undefined,
          category: filterCategory || undefined,
          available:
            filterAvailable === "true"
              ? true
              : filterAvailable === "false"
                ? false
                : undefined,
          type: filterType || undefined,
        }),
        fetchCategories(),
      ]);
      setItems(its);
      setCategories(cats);
    } finally {
      setLoading(false);
    }
  }, [search, filterCategory, filterAvailable, filterType]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    const defaultCategoryId =
      categories.find((c) => c.isActive)?.id ?? categories[0]?.id ?? "";
    setForm({ ...emptyForm, categoryId: defaultCategoryId });
    setFormError("");
    setFormOpen(true);
  };

  const openEdit = (it: ManagerMenuItem) => {
    setForm({
      id: it.id,
      categoryId: it.categoryId,
      name: it.name,
      description: it.description ?? "",
      price: it.price,
      imageUrl: it.imageUrl ?? "",
      type: it.type,
      isAvailable: it.isAvailable,
    });
    setFormError("");
    setFormOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.categoryId) {
      setFormError("Choose a category.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      const payload = {
        categoryId: form.categoryId,
        name: form.name.trim(),
        description: form.description.trim() || null,
        price: form.price,
        imageUrl: form.imageUrl.trim() || null,
        type: form.type,
        isAvailable: form.isAvailable,
      };
      if (form.id) {
        await updateMenuItem(form.id, payload);
        setFlash(`Updated "${form.name}".`);
      } else {
        await createMenuItem(payload);
        setFlash(`Added "${form.name}".`);
      }
      setFormOpen(false);
      await load();
    } catch (err) {
      setFormError(extractError(err, "Unable to save."));
    } finally {
      setSaving(false);
    }
  };

  const toggleAvailability = async (it: ManagerMenuItem) => {
    try {
      await updateMenuItem(it.id, { isAvailable: !it.isAvailable });
      setFlash(`${it.name} is now ${it.isAvailable ? "unavailable" : "available"}.`);
      await load();
    } catch (err) {
      setFlash(extractError(err, "Unable to toggle availability."));
    }
  };

  const remove = async (it: ManagerMenuItem) => {
    if (
      !window.confirm(
        `Delete "${it.name}"? Items that are part of past orders can't be deleted — in that case you'll be offered to mark it unavailable instead.`,
      )
    )
      return;
    try {
      await deleteMenuItem(it.id);
      setFlash(`Deleted "${it.name}".`);
      await load();
    } catch (err) {
      const msg = extractError(err, "Unable to delete.");
      if (window.confirm(`${msg}\n\nMark it unavailable instead?`)) {
        try {
          await updateMenuItem(it.id, { isAvailable: false });
          setFlash(`"${it.name}" is now hidden from the live menu.`);
          await load();
        } catch (e) {
          setFlash(extractError(e, "Unable to update."));
        }
      }
    }
  };

  const availableCategories = useMemo(
    () => categories.filter((c) => c.isActive),
    [categories],
  );

  return (
    <div>
      <PageHeader
        eyebrow="MENU"
        title="Menu items"
        description="Everything customers can order. Change price, hide items, or swap categories without disturbing past orders."
        actions={
          <Button onClick={openCreate} disabled={categories.length === 0}>
            <Plus size={16} /> New item
          </Button>
        }
      />

      {categories.length === 0 && (
        <div className="form-alert">
          Add at least one category first — items live inside a category.
        </div>
      )}

      {flash && <div className="form-success">{flash}</div>}

      <div className="filters-row">
        <label className="search-input">
          <Search size={15} />
          <input
            placeholder="Search by name…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <select
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={filterAvailable}
          onChange={(e) => setFilterAvailable(e.target.value as "" | "true" | "false")}
        >
          <option value="">All availability</option>
          <option value="true">Available</option>
          <option value="false">Hidden</option>
        </select>
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value as "" | ItemType)}
        >
          <option value="">All types</option>
          <option value="FOOD">Food</option>
          <option value="DRINK">Drink</option>
          <option value="OTHER">Other</option>
        </select>
      </div>

      {loading ? (
        <p className="muted">Loading…</p>
      ) : items.length === 0 ? (
        <div className="empty-card">
          <p>No menu items match the current filters.</p>
        </div>
      ) : (
        <div className="menu-table-wrap">
          <table className="menu-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Category</th>
                <th>Type</th>
                <th>Price</th>
                <th>Status</th>
                <th aria-label="actions"></th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.id}>
                  <td>
                    <strong>{it.name}</strong>
                    {it.description && (
                      <div className="muted small">{it.description}</div>
                    )}
                  </td>
                  <td>{it.categoryName ?? "—"}</td>
                  <td>{it.type}</td>
                  <td className="numeric">{it.price}</td>
                  <td>
                    <button
                      className={`pill ${it.isAvailable ? "pill-paid" : "pill-cancelled"}`}
                      onClick={() => void toggleAvailability(it)}
                      aria-label={`Toggle ${it.name} availability`}
                    >
                      {it.isAvailable ? "Available" : "Hidden"}
                    </button>
                  </td>
                  <td>
                    <div className="row-actions">
                      <button
                        className="icon-button"
                        onClick={() => openEdit(it)}
                        aria-label="Edit"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        className="icon-button"
                        onClick={() => void remove(it)}
                        aria-label="Delete"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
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
              <h2>{form.id ? "Edit menu item" : "New menu item"}</h2>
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
                  maxLength={120}
                  autoFocus
                />
              </label>
              <label className="field">
                <span>Category</span>
                <select
                  value={form.categoryId}
                  onChange={(e) =>
                    setForm({ ...form, categoryId: e.target.value })
                  }
                  required
                >
                  <option value="">Choose a category</option>
                  {availableCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="form-grid">
                <label className="field">
                  <span>Price</span>
                  <input
                    inputMode="decimal"
                    value={form.price}
                    onChange={(e) =>
                      setForm({ ...form, price: e.target.value })
                    }
                    pattern="^\d+(\.\d{1,2})?$"
                    required
                  />
                </label>
                <label className="field">
                  <span>Type</span>
                  <select
                    value={form.type}
                    onChange={(e) =>
                      setForm({ ...form, type: e.target.value as ItemType })
                    }
                  >
                    <option value="FOOD">Food</option>
                    <option value="DRINK">Drink</option>
                    <option value="OTHER">Other</option>
                  </select>
                </label>
              </div>
              <label className="field">
                <span>Description (optional)</span>
                <textarea
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  rows={3}
                  maxLength={1000}
                />
              </label>
              <label className="field">
                <span>Image URL (optional)</span>
                <input
                  type="url"
                  value={form.imageUrl}
                  onChange={(e) =>
                    setForm({ ...form, imageUrl: e.target.value })
                  }
                  placeholder="https://…"
                />
              </label>
              <label className="field-checkbox">
                <input
                  type="checkbox"
                  checked={form.isAvailable}
                  onChange={(e) =>
                    setForm({ ...form, isAvailable: e.target.checked })
                  }
                />
                <span>Available on the live menu</span>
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
