import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import { api } from "../services/api";
import { authSession } from "../services/authSession";
import type { AuthResponse, AuthUser } from "../types/auth";

interface AuthContextType {
  user: AuthUser | null;
  loading: boolean;
  login: (
    restaurantSlug: string,
    email: string,
    password: string,
  ) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

let restorePromise: Promise<void> | null = null;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const clearSession = useCallback(() => {
    authSession.clear();
    setUser(null);
  }, []);

  const loadCurrentUser = useCallback(async () => {
    const response = await api.get<{ user: AuthUser }>("/api/auth/me");

    const currentUser = response.data.user;

    authSession.setUser(currentUser);
    setUser(currentUser);

    return currentUser;
  }, []);

  useEffect(() => {
    authSession.setUnauthorizedHandler(clearSession);

    if (!restorePromise) {
      restorePromise = (async () => {
        try {
          const response = await api.post<AuthResponse>(
            "/api/auth/refresh",
            {},
          );

          const token = response.data.accessToken ?? response.data.token;

          if (!token) {
            throw new Error("No access token returned.");
          }

          authSession.setToken(token);
          await loadCurrentUser();
        } catch {
          clearSession();
        }
      })().finally(() => {
        setLoading(false);
        restorePromise = null;
      });
    }

    return () => {
      authSession.setUnauthorizedHandler(() => {});
    };
  }, [clearSession, loadCurrentUser]);

  const login = async (
    restaurantSlug: string,
    email: string,
    password: string,
  ) => {
    const response = await api.post<AuthResponse>("/api/auth/login", {
      restaurantSlug,
      email,
      password,
    });

    const token = response.data.accessToken ?? response.data.token;

    if (!token) {
      throw new Error("Login response did not contain an access token.");
    }

    authSession.setToken(token);

    try {
      await loadCurrentUser();
    } catch (error) {
      clearSession();
      throw error;
    }
  };

  const logout = async () => {
    try {
      await api.post("/api/auth/logout");
    } finally {
      clearSession();
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }

  return context;
}
