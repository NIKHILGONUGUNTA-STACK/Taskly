import { type UserSummary, type WorkspaceMembership } from "@taskly/shared";

export const API_BASE = (import.meta.env.VITE_API_URL || "/api/v1").trim().replace(/\/+$/, "");

let accessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;
let onSessionExpired: (() => void) | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function registerSessionExpiredHandler(fn: () => void) {
  onSessionExpired = fn;
}

export interface AuthResponse {
  accessToken: string;
  user: UserSummary;
  workspaces: WorkspaceMembership[];
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function tryRefresh(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const resp = await fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        credentials: "include",
      });
      if (!resp.ok) return null;
      const data = (await resp.json()) as AuthResponse;
      accessToken = data.accessToken;
      return data.accessToken;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true
): Promise<T> {
  const headers = new Headers(options.headers);
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }
  const isFormData = options.body instanceof FormData;
  if (!isFormData && options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const resp = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });

  if (resp.status === 401 && retryOn401 && !path.startsWith("/auth/")) {
    const fresh = await tryRefresh();
    if (fresh) {
      return apiRequest<T>(path, options, false);
    }
    accessToken = null;
    onSessionExpired?.();
  }

  if (!resp.ok) {
    let payload: { error?: { code?: string; message?: string; details?: unknown } } = {};
    try {
      payload = await resp.json();
    } catch {
      // non-json error
    }
    throw new ApiError(
      resp.status,
      payload.error?.code || "ERROR",
      payload.error?.message || `Request failed (${resp.status})`,
      payload.error?.details
    );
  }

  if (resp.status === 204) return undefined as T;
  return resp.json() as Promise<T>;
}

export const api = {
  get: <T>(path: string) => apiRequest<T>(path),
  post: <T>(path: string, body?: unknown) =>
    apiRequest<T>(path, {
      method: "POST",
      body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    }),
  patch: <T>(path: string, body?: unknown) =>
    apiRequest<T>(path, {
      method: "PATCH",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  delete: <T>(path: string) => apiRequest<T>(path, { method: "DELETE" }),
  downloadUrl: (path: string) => `${API_BASE}${path}`,
};
