/**
 * Platform admin axios instance. Separate from the restaurant-staff `api`
 * because the refresh cookie for admins is scoped to /api/admin and is a
 * different cookie name — mixing the two refresh paths would only cause
 * accidental cross-rotation.
 *
 * Access token lives in memory only (no localStorage), same policy as staff.
 */
import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";

const API_URL = import.meta.env.VITE_API_URL;

let adminToken: string | null = null;

export const adminAuthSession = {
  getToken: () => adminToken,
  setToken: (t: string | null) => {
    adminToken = t;
  },
  clear: () => {
    adminToken = null;
  },
};

export const adminApi = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

interface RetryConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

interface TokenResponse {
  accessToken?: string;
  token?: string;
}

const authEndpoints = ["/api/admin/login", "/api/admin/refresh", "/api/admin/logout"];
const isAuthEndpoint = (url?: string) => authEndpoints.some((e) => url?.includes(e));

let refreshPromise: Promise<string> | null = null;

async function refreshAccessToken(): Promise<string> {
  if (!refreshPromise) {
    refreshPromise = axios
      .post<TokenResponse>(`${API_URL}/api/admin/refresh`, {}, { withCredentials: true })
      .then((r) => {
        const token = r.data.accessToken ?? r.data.token;
        if (!token) throw new Error("No admin access token in refresh response.");
        adminToken = token;
        return token;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

adminApi.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (isAuthEndpoint(config.url)) {
    delete config.headers.Authorization;
    return config;
  }
  if (adminToken) {
    config.headers.Authorization = `Bearer ${adminToken}`;
  } else {
    delete config.headers.Authorization;
  }
  return config;
});

adminApi.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const original = error.config as RetryConfig | undefined;
    if (!original || isAuthEndpoint(original.url) || original._retry) {
      throw error;
    }
    if (error.response?.status !== 401) throw error;
    original._retry = true;
    try {
      const token = await refreshAccessToken();
      original.headers = original.headers ?? {};
      (original.headers as Record<string, string>).Authorization = `Bearer ${token}`;
      return adminApi(original);
    } catch (refreshErr) {
      adminToken = null;
      throw refreshErr;
    }
  },
);
