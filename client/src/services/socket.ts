import { io, type Socket } from "socket.io-client";

import { authSession } from "./authSession";
import { refreshAccessTokenShared } from "./api";

const SOCKET_URL = import.meta.env.VITE_API_URL;

export type ConnectionStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "error";

type Listener = (status: ConnectionStatus) => void;

/**
 * One shared Socket.IO connection per browser tab for authenticated staff.
 * Components subscribe to events against this socket; on reconnect they must
 * refetch authoritative data themselves (the DB is the source of truth —
 * Socket.IO events are signals, not records).
 *
 * The connection follows the access token currently in memory. When the
 * token is refreshed, we re-negotiate with the new token so the server's
 * auth middleware is re-run. When the user logs out, the socket is
 * explicitly disconnected so no stale identity keeps receiving events.
 */
class StaffSocketManager {
  private socket: Socket | null = null;
  private status: ConnectionStatus = "disconnected";
  private listeners = new Set<Listener>();
  private refreshing = false;

  getStatus() {
    return this.status;
  }

  onStatus(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private setStatus(s: ConnectionStatus) {
    this.status = s;
    this.listeners.forEach((fn) => fn(s));
  }

  /** Returns the connected or connecting socket. Creates it on first use. */
  connect(): Socket | null {
    const token = authSession.getToken();
    if (!token) return null;

    if (this.socket) {
      if (!this.socket.connected && !this.socket.active) {
        this.socket.auth = { token, scope: "staff" };
        this.socket.connect();
      }
      return this.socket;
    }

    this.setStatus("connecting");
    const sock = io(SOCKET_URL, {
      auth: { token, scope: "staff" },
      transports: ["websocket", "polling"],
      withCredentials: true,
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });

    sock.on("connect", () => this.setStatus("connected"));
    sock.io.on("reconnect_attempt", () => {
      // Always hand the most recent token to the next attempt so a refresh
      // during downtime is picked up on the first retry.
      const fresh = authSession.getToken();
      if (fresh) sock.auth = { token: fresh, scope: "staff" };
      this.setStatus("reconnecting");
    });
    sock.on("disconnect", (reason) => {
      // "io client disconnect" means WE called disconnect() (logout), so
      // don't mark as reconnecting.
      if (reason === "io client disconnect") this.setStatus("disconnected");
      else this.setStatus("reconnecting");
    });
    sock.on("connect_error", async (err) => {
      // UNAUTHORIZED here is almost always token expiry. Refresh via the
      // shared axios flow, then let socket.io retry — it will pick up the
      // new token from the handler above.
      if (err.message === "UNAUTHORIZED" && !this.refreshing) {
        this.refreshing = true;
        try {
          await refreshAccessTokenShared();
        } catch {
          // Refresh failed — AuthContext will log the user out and clear
          // the socket via its logout path.
          this.setStatus("error");
        } finally {
          this.refreshing = false;
        }
      } else {
        this.setStatus("error");
      }
    });

    this.socket = sock;
    return sock;
  }

  disconnect() {
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.setStatus("disconnected");
  }

  getSocket() {
    return this.socket;
  }
}

export const staffSocket = new StaffSocketManager();

/**
 * A guest socket is scoped to one guest token (one table session). It is
 * created when the customer page mounts and torn down when they leave.
 * Reconnect is handled the same way as staff — on connect, the component
 * should refetch the receipt from the authoritative API.
 */
export function createGuestSocket(guestToken: string): Socket {
  return io(SOCKET_URL, {
    auth: { token: guestToken, scope: "guest" },
    transports: ["websocket", "polling"],
    withCredentials: true,
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  });
}
