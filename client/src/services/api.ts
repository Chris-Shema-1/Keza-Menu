import axios, {
  AxiosError,
  type InternalAxiosRequestConfig,
} from "axios";

import { authSession } from "./authSession";

const API_URL = import.meta.env.VITE_API_URL;

export const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

interface RetryConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

interface TokenResponse {
  token?: string;
  accessToken?: string;
}

let refreshPromise: Promise<string> | null = null;

/**
 * Exported so the socket layer can reuse the same single-flight refresh. If
 * it kicked off its own refresh we would double-rotate the refresh cookie,
 * and whichever one lost the race would log the user out.
 */
export function refreshAccessTokenShared(): Promise<string> {
  return refreshAccessToken();
}

const authEndpoints = [
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/refresh",
  "/api/auth/logout",
  "/api/auth/logout-all",
];

function isAuthEndpoint(url?: string) {
  return authEndpoints.some((endpoint) => url?.includes(endpoint));
}

async function refreshAccessToken(): Promise<string> {
  if (!refreshPromise) {
    refreshPromise = axios
      .post<TokenResponse>(
        `${API_URL}/api/auth/refresh`,
        {},
        { withCredentials: true },
      )
      .then((response) => {
        const token = response.data.accessToken ?? response.data.token;

        if (!token) {
          throw new Error("Refresh response did not contain an access token.");
        }

        authSession.setToken(token);
        return token;
      })
      .catch((error) => {
        authSession.clear();
        authSession.notifyUnauthorized();
        throw error;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
}

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (isAuthEndpoint(config.url)) {
    delete config.headers.Authorization;
    return config;
  }

  const token = authSession.getToken();

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  } else {
    delete config.headers.Authorization;
  }

  return config;
});

api.interceptors.response.use(
  (response) => response,

  async (error: AxiosError) => {
    const originalRequest = error.config as RetryConfig | undefined;

    // 402 Payment Required → the manager's subscription has lapsed. Jump to the billing
    // page, but never from the billing page itself (where a genuine 402 is expected) and
    // never from the guest/public surfaces (no manager session to redirect).
    if (
      error.response?.status === 402 &&
      typeof window !== "undefined" &&
      !originalRequest?.url?.includes("/api/billing/")
    ) {
      const match = window.location.pathname.match(/^\/r\/([^/]+)\/manager/);
      if (match) {
        const target = `/r/${match[1]}/manager/billing`;
        if (window.location.pathname !== target) {
          window.location.assign(target);
        }
      }
    }

    if (
      error.response?.status !== 401 ||
      !originalRequest ||
      originalRequest._retry ||
      isAuthEndpoint(originalRequest.url)
    ) {
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    try {
      const newToken = await refreshAccessToken();

      originalRequest.headers.Authorization = `Bearer ${newToken}`;

      return api(originalRequest);
    } catch (refreshError) {
      return Promise.reject(refreshError);
    }
  },
);
