"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, hasSessionHint, refreshSession, registerSessionListener, setAccessToken, type TokenResponse } from "./api";
import type { Message, User, UserSettings } from "./types";

type Status = "loading" | "authenticated" | "anonymous";

export type LoginResult = { kind: "ok" } | { kind: "totp"; challengeToken: string } | { kind: "unverified" };

type AuthContextValue = {
  user: User | null;
  status: Status;
  signup: (email: string, username: string, password: string) => Promise<Message>;
  verifyEmail: (email: string, code: string) => Promise<void>;
  resendOtp: (email: string) => Promise<Message>;
  login: (email: string, password: string) => Promise<LoginResult>;
  loginTotp: (challengeToken: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (u: User) => void;
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<User | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const settingsSeq = useRef(0);

  const applySession = useCallback((data: TokenResponse) => {
    setAccessToken(data.access_token);
    setUserState(data.user);
    setStatus("authenticated");
  }, []);

  useEffect(() => {
    registerSessionListener((u) => {
      setUserState(u);
      setStatus(u ? "authenticated" : "anonymous");
    });
    // Restore the session from the refresh cookie on first load (only if we were logged in before).
    if (!hasSessionHint()) {
      queueMicrotask(() => setStatus("anonymous"));
      return;
    }
    refreshSession().then((ok) => {
      if (!ok) setStatus("anonymous");
    });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      signup: (email, username, password) =>
        api<Message>("/auth/signup", { method: "POST", body: { email, username, password }, auth: false }),
      verifyEmail: async (email, code) => {
        applySession(await api<TokenResponse>("/auth/verify-email", { method: "POST", body: { email, code }, auth: false }));
      },
      resendOtp: (email) => api<Message>("/auth/resend-otp", { method: "POST", body: { email }, auth: false }),
      login: async (email, password) => {
        try {
          const res = await api<TokenResponse | { status: "totp_required"; challenge_token: string }>("/auth/login", {
            method: "POST",
            body: { email, password },
            auth: false,
          });
          if (res.status === "totp_required") return { kind: "totp", challengeToken: res.challenge_token };
          applySession(res);
          return { kind: "ok" };
        } catch (e) {
          if (e instanceof ApiError && e.status === 403) return { kind: "unverified" };
          throw e;
        }
      },
      loginTotp: async (challengeToken, code) => {
        applySession(
          await api<TokenResponse>("/auth/login/totp", {
            method: "POST",
            body: { challenge_token: challengeToken, code },
            auth: false,
          }),
        );
      },
      logout: async () => {
        try {
          await api<Message>("/auth/logout", { method: "POST", auth: false });
        } finally {
          setAccessToken(null);
          setUserState(null);
          setStatus("anonymous");
        }
      },
      setUser: setUserState,
      updateSettings: async (patch) => {
        // Optimistic, and only the latest request's response is applied: quick repeated changes
        // (e.g. toggling the theme 3 times) must not be undone by an older reply arriving late.
        const seq = ++settingsSeq.current;
        let before: User | null = null;
        setUserState((u) => {
          before = u;
          return u ? { ...u, settings: { ...u.settings, ...patch } } : u;
        });
        try {
          const fresh = await api<User>("/users/me", { method: "PATCH", body: { settings: patch } });
          if (seq === settingsSeq.current) setUserState(fresh);
        } catch (e) {
          if (seq === settingsSeq.current && before) setUserState(before);
          throw e;
        }
      },
    }),
    [user, status, applySession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
