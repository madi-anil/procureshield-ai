import axios, { type AxiosError, type InternalAxiosRequestConfig } from "axios";
import type { TokenRefreshResponse } from "../types/auth";

const ACCESS_TOKEN_KEY = "procureshield_access_token";
const USER_KEY = "procureshield_user";
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";

export const AUTH_EXPIRED_EVENT = "procureshield:auth-expired";

type TokenListener = (token: string | null) => void;
const listeners = new Set<TokenListener>();

let inMemoryAccessToken: string | null = null;

function readInitialAccessToken(): string | null {
  if (inMemoryAccessToken) return inMemoryAccessToken;
  try {
    const stored = sessionStorage.getItem(ACCESS_TOKEN_KEY);
    inMemoryAccessToken = stored;
    return stored;
  } catch {
    return null;
  }
}

function emitAccessToken(token: string | null) {
  listeners.forEach((listener) => listener(token));
}

function notifyAuthExpired() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
  }
}

export const tokenStorage = {
  getAccessToken: (): string | null => readInitialAccessToken(),
  setAccessToken: (accessToken: string | null) => {
    inMemoryAccessToken = accessToken;
    try {
      if (accessToken) {
        sessionStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
      } else {
        sessionStorage.removeItem(ACCESS_TOKEN_KEY);
      }
    } catch {
      // Ignore storage access errors in restricted contexts
    }
    emitAccessToken(accessToken);
  },
  setTokens: (accessToken: string, _refreshToken?: string) => {
    tokenStorage.setAccessToken(accessToken);
  },
  clear: () => {
    inMemoryAccessToken = null;
    try {
      sessionStorage.removeItem(ACCESS_TOKEN_KEY);
      sessionStorage.removeItem(USER_KEY);
    } catch {
      // Ignore storage access errors in restricted contexts
    }
    emitAccessToken(null);
  },
  subscribe: (listener: TokenListener): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = tokenStorage.getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (typeof FormData !== "undefined" && config.data instanceof FormData) {
    delete config.headers["Content-Type"];
  }
  return config;
});

let isRefreshing = false;
let pendingQueue: Array<(token: string | null) => void> = [];

function resolveQueue(token: string | null) {
  pendingQueue.forEach((callback) => callback(token));
  pendingQueue = [];
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as
      | (InternalAxiosRequestConfig & {
          _retry?: boolean;
          _skipAuthRefresh?: boolean;
        })
      | undefined;

    const isAuthRoute =
      originalRequest?.url?.includes("/auth/login") ||
      originalRequest?.url?.includes("/auth/register") ||
      originalRequest?.url?.includes("/auth/refresh") ||
      originalRequest?.url?.includes("/auth/logout");

    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !originalRequest._skipAuthRefresh &&
      !isAuthRoute
    ) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          pendingQueue.push((newToken) => {
            if (!newToken) {
              reject(error);
              return;
            }
            originalRequest.headers.Authorization = `Bearer ${newToken}`;
            resolve(apiClient(originalRequest));
          });
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshResponse = await axios.post<TokenRefreshResponse>(
          `${API_BASE_URL}/auth/refresh`,
          undefined,
          { withCredentials: true }
        );
        const nextAccessToken = refreshResponse.data.accessToken;

        tokenStorage.setAccessToken(nextAccessToken);
        resolveQueue(nextAccessToken);

        originalRequest.headers.Authorization = `Bearer ${nextAccessToken}`;
        return apiClient(originalRequest);
      } catch (refreshError) {
        tokenStorage.clear();
        resolveQueue(null);
        notifyAuthExpired();
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);