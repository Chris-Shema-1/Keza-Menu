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
import type { AuthResponse, AuthUser, Restaurant } from "../types/auth";

interface AuthContextType {
  user: AuthUser | null;
  restaurant: Restaurant | null;
  loading: boolean;
  login: (
    restaurantSlug: string,
    email: string,
    password: string,
  ) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshRestaurant: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

let restorePromise: Promise<void> | null = null;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [loading, setLoading] = useState(true);

  const clearSession = useCallback(() => {
    authSession.clear();
    setUser(null);
    setRestaurant(null);
  }, []);

  /** Load user + their restaurant in parallel. Both are needed before any
   *  slug-aware route can resolve, so we await them together before marking
   *  the session restored. */
  const loadCurrentUserAndRestaurant = useCallback(async () => {
    const [userRes, restaurantRes] = await Promise.all([
      api.get<{ user: AuthUser }>("/api/auth/me"),
      api.get<{ restaurant: Restaurant }>("/api/restaurant/me"),
    ]);

    authSession.setUser(userRes.data.user);
    setUser(userRes.data.user);
    setRestaurant(restaurantRes.data.restaurant);

    return userRes.data.user;
  }, []);

  const refreshRestaurant = useCallback(async () => {
    const res = await api.get<{ restaurant: Restaurant }>("/api/restaurant/me");
    setRestaurant(res.data.restaurant);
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

          if (!token) throw new Error("No access token returned.");

          authSession.setToken(token);
          await loadCurrentUserAndRestaurant();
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
  }, [clearSession, loadCurrentUserAndRestaurant]);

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
    if (!token) throw new Error("Login response did not contain an access token.");

    authSession.setToken(token);

    try {
      return await loadCurrentUserAndRestaurant();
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
    <AuthContext.Provider
      value={{ user, restaurant, loading, login, logout, refreshRestaurant }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider.");
  return context;
}
