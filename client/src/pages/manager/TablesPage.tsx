import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import QRCode from "qrcode";
import {
  Plus,
  RefreshCw,
  Download,
  Printer,
  Copy,
  Trash2,
  Pencil,
  X,
  Save,
  QrCode,
} from "lucide-react";

import Button from "../../components/ui/Button";
import PageHeader from "../../components/ui/PageHeader";
import { useAuth } from "../../contexts/AuthContext";
import {
  createTable,
  deleteTable,
  fetchTables,
  regenerateTableQr,
  updateTable,
} from "../../services/management.service";
import type { ManagerTable } from "../../types/management";

function extractError(err: unknown, fallback: string) {
  const r = err as { response?: { data?: { message?: string } } };
  return r?.response?.data?.message ?? fallback;
}

export default function TablesPage() {
  const { restaurant } = useAuth();
  const [tables, setTables] = useState<ManagerTable[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ManagerTable | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [formOpen, setFormOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [flash, setFlash] = useState("");
  const printRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await fetchTables();
      setTables(rows);
      if (selected) {
        const fresh = rows.find((t) => t.id === selected.id) ?? null;
        setSelected(fresh);
      }
    } finally {
      setLoading(false);
    }
  }, [selected]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const customerUrl = useCallback(
    (t: ManagerTable) => `${window.location.origin}${t.customerPath}`,
    [],
  );

  // Render QR for selected table
  useEffect(() => {
    if (!selected) {
      setQrDataUrl("");
      return;
    }
    QRCode.toDataURL(customerUrl(selected), { width: 400, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(""));
  }, [selected, customerUrl]);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const t = await createTable(newName.trim());
      setFlash(`Created "${t.name}".`);
      setFormOpen(false);
      setNewName("");
      await load();
      setSelected(t);
    } catch (err) {
      setFormError(extractError(err, "Unable to create table."));
    } finally {
      setSaving(false);
    }
  };

  const rename = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      const t = await updateTable(selected.id, { name: renameValue.trim() });
      setSelected(t);
      setFlash(`Renamed to "${t.name}".`);
      setRenameOpen(false);
      await load();
    } catch (err) {
      setFlash(extractError(err, "Unable to rename."));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (t: ManagerTable) => {
    try {
      const updated = await updateTable(t.id, { isActive: !t.isActive });
      setSelected(updated);
      setFlash(
        updated.isActive ? `"${updated.name}" is live.` : `"${updated.name}" is paused.`,
      );
      await load();
    } catch (err) {
      setFlash(extractError(err, "Unable to update table."));
    }
  };

  const regenerate = async () => {
    if (!selected) return;
    if (
      !window.confirm(
        `Regenerate the QR code for "${selected.name}"? Previously printed QR codes for this table will stop working immediately.`,
      )
    )
      return;
    try {
      const updated = await regenerateTableQr(selected.id);
      setSelected(updated);
      setFlash(`New QR code generated for "${updated.name}". Reprint it.`);
      await load();
    } catch (err) {
      setFlash(extractError(err, "Unable to regenerate QR."));
    }
  };

  const remove = async (t: ManagerTable) => {
    if (
      !window.confirm(
        `Delete "${t.name}"? Only new tables with no history can be deleted; tables with past sessions must be deactivated instead.`,
      )
    )
      return;
    try {
      await deleteTable(t.id);
      setFlash(`Deleted "${t.name}".`);
      if (selected?.id === t.id) setSelected(null);
      await load();
    } catch (err) {
      setFlash(extractError(err, "Unable to delete."));
    }
  };

  const copyUrl = async (t: ManagerTable) => {
    try {
      await navigator.clipboard.writeText(customerUrl(t));
      setFlash("Customer URL copied.");
    } catch {
      setFlash("Unable to copy — select the URL manually.");
    }
  };

  const downloadPng = () => {
    if (!qrDataUrl || !selected) return;
    const a = document.createElement("a");
    a.href = qrDataUrl;
    a.download = `${(restaurant?.slug ?? "restaurant")}-${selected.name.replace(/\s+/g, "-").toLowerCase()}.png`;
    a.click();
  };

  const printQr = () => {
    window.print();
  };

  return (
    <div className="tables-page">
      <PageHeader
        eyebrow="OPERATIONS"
        title="Tables & QR codes"
        description="Each table has a unique QR code that opens the customer menu. Regenerate a code if the old print is lost or compromised."
        actions={<Button onClick={() => setFormOpen(true)}><Plus size={16} /> New table</Button>}
      />

      {flash && <div className="form-success no-print">{flash}</div>}

      <div className="tables-layout no-print">
        <section className="tables-list">
          {loading ? (
            <p className="muted">Loading…</p>
          ) : tables.length === 0 ? (
            <div className="empty-card">
              <p>No tables yet. Add one to generate its QR code.</p>
            </div>
          ) : (
            <ul className="table-cards">
              {tables.map((t) => (
                <li key={t.id}>
                  <button
                    className={`table-card ${selected?.id === t.id ? "active" : ""}`}
                    onClick={() => setSelected(t)}
                  >
                    <div className="table-card-head">
                      <strong>{t.name}</strong>
                      <span className={`pill ${t.isActive ? "pill-paid" : "pill-cancelled"}`}>
                        {t.isActive ? "Active" : "Paused"}
                      </span>
                    </div>
                    {t.hasOpenSession && (
                      <span className="pill pill-pending">Open session</span>
                    )}
                    <div className="muted small table-token">{t.qrToken.slice(0, 10)}…</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="qr-detail">
          {!selected ? (
            <div className="empty-card">
              <QrCode size={22} />
              <p>Select a table to see its QR code.</p>
            </div>
          ) : (
            <>
              <header className="detail-head">
                <div>
                  <span className="eyebrow">{restaurant?.name}</span>
                  <h2>{selected.name}</h2>
                </div>
                <div className="row-actions">
                  <button
                    className="icon-button"
                    onClick={() => {
                      setRenameValue(selected.name);
                      setRenameOpen(true);
                    }}
                    aria-label="Rename"
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    className="icon-button"
                    onClick={() => void toggleActive(selected)}
                    aria-label="Toggle active"
                    title={selected.isActive ? "Pause table" : "Activate table"}
                  >
                    {selected.isActive ? "⏸" : "▶"}
                  </button>
                  <button
                    className="icon-button"
                    onClick={() => void remove(selected)}
                    aria-label="Delete"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </header>

              {qrDataUrl ? (
                <div className="qr-preview">
                  <img src={qrDataUrl} alt={`QR code for ${selected.name}`} />
                </div>
              ) : (
                <p className="muted">Generating…</p>
              )}

              <div className="qr-url">
                <code>{customerUrl(selected)}</code>
              </div>

              <div className="qr-actions">
                <Button variant="secondary" onClick={() => void copyUrl(selected)}>
                  <Copy size={15} /> Copy URL
                </Button>
                <Button variant="secondary" onClick={downloadPng}>
                  <Download size={15} /> Download PNG
                </Button>
                <Button variant="secondary" onClick={printQr}>
                  <Printer size={15} /> Print
                </Button>
                <Button variant="danger" onClick={() => void regenerate()}>
                  <RefreshCw size={15} /> Regenerate QR
                </Button>
              </div>
            </>
          )}
        </aside>
      </div>

      {/* Print-only layout */}
      {selected && qrDataUrl && (
        <div className="print-only" ref={printRef}>
          <div className="print-sheet">
            <h2 className="print-restaurant">{restaurant?.name}</h2>
            <p className="print-eyebrow">{selected.name}</p>
            <img src={qrDataUrl} alt="" className="print-qr" />
            <p className="print-instruction">Scan to view the menu and order</p>
          </div>
        </div>
      )}

      {formOpen && (
        <div className="modal-backdrop" onClick={() => setFormOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <header className="modal-head">
              <h2>New table</h2>
              <button
                className="icon-button"
                onClick={() => setFormOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </header>
            <form onSubmit={create} className="modal-form">
              <label className="field">
                <span>Name</span>
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Table 01"
                  required
                  minLength={1}
                  maxLength={40}
                  autoFocus
                />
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

      {renameOpen && selected && (
        <div className="modal-backdrop" onClick={() => setRenameOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <header className="modal-head">
              <h2>Rename table</h2>
              <button
                className="icon-button"
                onClick={() => setRenameOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </header>
            <form onSubmit={rename} className="modal-form">
              <label className="field">
                <span>Name</span>
                <input
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  required
                  minLength={1}
                  maxLength={40}
                  autoFocus
                />
              </label>
              <div className="modal-actions">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setRenameOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" loading={saving}>
                  Save
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
