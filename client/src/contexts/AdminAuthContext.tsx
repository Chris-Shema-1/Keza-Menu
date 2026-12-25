import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import { adminApi, adminAuthSession } from "../services/adminApi";

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: "SUPER_ADMIN";
}

interface AdminAuthContextType {
  admin: AdminUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<AdminUser>;
  logout: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextType | undefined>(undefined);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);

  const loadMe = useCallback(async () => {
    const res = await adminApi.get<{ user: AdminUser }>("/api/admin/me");
    setAdmin(res.data.user);
    return res.data.user;
  }, []);

  // On mount, try to restore from the HttpOnly cookie. If there's no cookie
  // or it's expired, the refresh interceptor returns 401 and we end up signed
  // out, which is fine for the /admin/login page.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await loadMe();
      } catch {
        if (!cancelled) {
          adminAuthSession.clear();
          setAdmin(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadMe]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await adminApi.post<{ accessToken: string; user: AdminUser }>(
        "/api/admin/login",
        { email, password },
      );
      adminAuthSession.setToken(res.data.accessToken);
      setAdmin(res.data.user);
      return res.data.user;
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await adminApi.post("/api/admin/logout");
    } catch {
      // ignore — we still clear local state
    }
    adminAuthSession.clear();
    setAdmin(null);
  }, []);

  return (
    <AdminAuthContext.Provider value={{ admin, loading, login, logout }}>
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const v = useContext(AdminAuthContext);
  if (!v) throw new Error("useAdminAuth must be used inside AdminAuthProvider");
  return v;
}
