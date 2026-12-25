import { useCallback, useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";

import { api } from "../../services/api";
import {
  useSocket,
  useSocketEvent,
} from "../../contexts/SocketContext";

interface NotificationRow {
  id: string;
  type: string;
  title: string;
  message: string;
  createdAt: string;
  readAt: string | null;
}

/**
 * Bell icon with an unread badge. The badge is a live count driven by the
 * persisted notification table so an offline user who comes back online
 * still sees everything they missed. Clicking opens a short panel of the
 * 20 most recent items; opening the panel marks everything as read in one
 * DB write — simpler for staff than per-row acknowledgement.
 */
export default function NotificationBell({
  roleLabel,
}: {
  roleLabel?: string;
}) {
  const { status } = useSocket();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<NotificationRow[]>([]);
  const [unread, setUnread] = useState(0);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const loadList = useCallback(async () => {
    try {
      const { data } = await api.get<{ notifications: NotificationRow[] }>(
        "/api/notifications",
      );
      setRows(data.notifications);
    } catch {
      /* non-critical; next event will try again */
    }
  }, []);

  const loadCount = useCallback(async () => {
    try {
      const { data } = await api.get<{ unread: number }>(
        "/api/notifications/unread-count",
      );
      setUnread(data.unread);
    } catch {
      /* non-critical */
    }
  }, []);

  // Initial load + refresh on reconnect — DB is authoritative, so a missed
  // notification:new event never loses the badge.
  useEffect(() => {
    void loadCount();
  }, [loadCount]);

  useEffect(() => {
    if (status === "connected") {
      void loadCount();
    }
  }, [status, loadCount]);

  useSocketEvent<NotificationRow>("notification:new", (payload) => {
    setUnread((u) => u + 1);
    if (open) setRows((existing) => [payload, ...existing].slice(0, 20));
  });

  // Close on click-outside.
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);

  const togglePanel = async () => {
    if (!open) {
      await loadList();
      setOpen(true);
      // Mark everything read when the panel opens. Server is idempotent —
      // repeat opens cost at most one 0-row update.
      if (unread > 0) {
        try {
          await api.post("/api/notifications/read-all");
          setUnread(0);
        } catch {
          /* non-critical; next load corrects it */
        }
      }
    } else {
      setOpen(false);
    }
  };

  const dotTitle =
    status === "connected"
      ? "Live"
      : status === "connecting" || status === "reconnecting"
        ? "Reconnecting…"
        : "Offline";

  return (
    <div className="bell-wrap" ref={panelRef}>
      <button
        type="button"
        className="icon-button bell-btn"
        onClick={() => void togglePanel()}
        aria-label={`Notifications (${unread} unread)`}
      >
        <Bell size={19} />
        {unread > 0 && (
          <span className="bell-badge" aria-hidden="true">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
        <span
          className={`bell-dot bell-dot-${status}`}
          aria-hidden="true"
          title={dotTitle}
        />
      </button>

      {open && (
        <div className="bell-panel" role="dialog" aria-label="Notifications">
          <div className="bell-panel-head">
            <strong>Notifications</strong>
            {roleLabel && <span className="bell-panel-role">{roleLabel}</span>}
          </div>
          {rows.length === 0 ? (
            <div className="bell-empty">You&apos;re all caught up.</div>
          ) : (
            <ul className="bell-list">
              {rows.map((n) => (
                <li
                  key={n.id}
                  className={`bell-item ${n.readAt ? "" : "bell-item-unread"}`}
                >
                  <div className="bell-item-title">{n.title}</div>
                  <div className="bell-item-msg">{n.message}</div>
                  <div className="bell-item-time">
                    {new Date(n.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
