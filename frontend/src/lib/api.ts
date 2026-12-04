/**
 * Tiny typed fetch wrapper for the FastAPI backend.
 * - Access token lives in memory only.
 * - Refresh token is an httpOnly cookie set by the API (path /api/auth).
 * - On 401, we try one silent refresh and replay the request.
 */
import type { User } from "./types";

// In production this is "/api": Vercel forwards it to the backend (see next.config.ts), so the
// refresh cookie is first-party.
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api";

/** Live nudges. Vercel can't forward WebSockets, so production points straight at the backend. */
export const WS_URL: string | null =
  process.env.NEXT_PUBLIC_WS_URL ?? (/^https?:/.test(API_URL) ? `${API_URL.replace(/^http/, "ws")}/ws` : null);

export class ApiError extends Error {
  constructor(
    public status: number,
    public detail: string,
    public fields?: Record<string, string>,
  ) {
    super(detail);
  }
}

let accessToken: string | null = null;
let refreshInFlight: Promise<boolean> | null = null;
let onSessionChange: ((user: User | null) => void) | null = null;

// Non-secret hint that a refresh cookie probably exists, so logged-out visits skip a refresh that would 401.
const SESSION_HINT = "grindset:session";
export const hasSessionHint = () => typeof window !== "undefined" && localStorage.getItem(SESSION_HINT) === "1";

export function setAccessToken(token: string | null) {
  accessToken = token;
  if (typeof window !== "undefined") {
    if (token) localStorage.setItem(SESSION_HINT, "1");
    else localStorage.removeItem(SESSION_HINT);
  }
}

/** For the WebSocket, which can't send headers. */
export const getAccessToken = () => accessToken;

export function registerSessionListener(fn: (user: User | null) => void) {
  onSessionChange = fn;
}

type TokenResponse = { status: "ok"; access_token: string; expires_in: number; user: User };

async function parseError(res: Response): Promise<ApiError> {
  let detail = res.statusText || "Something went wrong";
  let fields: Record<string, string> | undefined;
  try {
    const body = await res.json();
    if (typeof body.detail === "string") detail = body.detail;
    else if (Array.isArray(body.detail)) {
      // Pydantic validation errors -> { field: message }
      fields = {};
      for (const e of body.detail) {
        const key = e.loc?.[e.loc.length - 1] ?? "form";
        fields[key] = String(e.msg ?? "Invalid").replace(/^Value error, /, "");
      }
      detail = Object.values(fields)[0] ?? "Please check the form";
    } else if (typeof body.error === "string") detail = body.error;
  } catch {
    /* non-JSON */
  }
  if (res.status === 429 && detail === res.statusText) detail = "Too many attempts. Take a breath and try again in a minute.";
  return new ApiError(res.status, detail, fields);
}

/** Exchanges the refresh cookie for a new access token. Deduplicated across callers. */
export function refreshSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch(`${API_URL}/auth/refresh`, { method: "POST", credentials: "include" });
        if (!res.ok) {
          setAccessToken(null);
          onSessionChange?.(null);
          return false;
        }
        const data = (await res.json()) as TokenResponse;
        setAccessToken(data.access_token);
        onSessionChange?.(data.user);
        return true;
      } catch {
        return false;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

type Options = Omit<RequestInit, "body"> & { body?: unknown; auth?: boolean };

/* Requests in flight that the person is waiting on (background polling is left out). */
const BACKGROUND = /^\/(social|notifications|rooms\/|chat\/|duels|friends|game\/|ai\/status)/;
let pending = 0;
const pendingListeners = new Set<() => void>();
export const pendingRequests = () => pending;
export const subscribePending = (cb: () => void) => {
  pendingListeners.add(cb);
  return () => pendingListeners.delete(cb);
};
function track(delta: number) {
  pending += delta;
  queueMicrotask(() => pendingListeners.forEach((l) => l()));
}

export async function api<T>(path: string, { body, auth = true, headers, ...init }: Options = {}): Promise<T> {
  const doFetch = () =>
    fetch(`${API_URL}${path}`, {
      ...init,
      credentials: "include",
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(auth && accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

  const visible = !(BACKGROUND.test(path) && (init.method ?? "GET") === "GET");
  if (visible) track(1);
  let res: Response;
  try {
    try {
      res = await doFetch();
    } catch {
      throw new ApiError(0, "Can't reach the server. Is the API running?");
    }
    if (res.status === 401 && auth && (await refreshSession())) {
      res = await doFetch();
    }
  } finally {
    if (visible) track(-1);
  }
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export type { TokenResponse };
