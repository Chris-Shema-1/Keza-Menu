import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Socket } from "socket.io-client";

import { staffSocket, type ConnectionStatus } from "../services/socket";
import { useAuth } from "./AuthContext";

interface SocketContextType {
  socket: Socket | null;
  status: ConnectionStatus;
}

const SocketContext = createContext<SocketContextType | undefined>(undefined);

/**
 * Wraps the shared staff socket in a React context. The provider connects
 * when a user is present and disconnects on logout, so components inside
 * the manager/waiter/chef trees can safely assume the socket matches the
 * current session.
 */
export function SocketProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [status, setStatus] = useState<ConnectionStatus>(staffSocket.getStatus());
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const unsub = staffSocket.onStatus(setStatus);
    return () => {
      unsub();
    };
  }, []);

  useEffect(() => {
    if (user) {
      socketRef.current = staffSocket.connect();
    } else {
      staffSocket.disconnect();
      socketRef.current = null;
    }
    // On logout we deliberately drop the connection; there's no other way
    // to force the server to stop emitting to a stale identity.
  }, [user]);

  return (
    <SocketContext.Provider
      value={{ socket: socketRef.current, status }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error("useSocket must be used inside SocketProvider.");
  return ctx;
}

/**
 * Subscribe to one event. Handler is stored in a ref so callers can pass
 * a fresh closure on each render without re-subscribing.
 */
export function useSocketEvent<T = unknown>(
  event: string,
  handler: (payload: T) => void,
) {
  const { socket } = useSocket();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!socket) return;
    const cb = (payload: T) => handlerRef.current(payload);
    socket.on(event, cb);
    return () => {
      socket.off(event, cb);
    };
  }, [socket, event]);
}

/**
 * Debounced refetch helper: use when several events (new order with 4 items
 * → 4 item:status events) should coalesce into one API call.
 */
export function useDebouncedRefetch(fn: () => void, ms = 300) {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const trigger = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => fnRef.current(), ms);
  };

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return trigger;
}
