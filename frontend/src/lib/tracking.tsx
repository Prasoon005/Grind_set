"use client";

/**
 * Tracking state shared across the app:
 * - an override store so every row/drawer showing a problem updates instantly (optimistic),
 * - `useTrack()` to change status/confidence/time with celebration + cache refresh,
 * - the global solve timer (one at a time) with a floating pill.
 */
import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { useSWRConfig } from "swr";
import { api, ApiError } from "./api";
import { useAuth } from "./auth";
import { chime, confetti } from "./feedback";
import type { ProblemStatus, Timer, TrackResult } from "./types";
import { useApi } from "./use-api";

/* ---------- override store ---------- */
type Override = { status?: ProblemStatus; confidence?: number | null };
const overrides = new Map<string, Override>();
const listeners = new Set<() => void>();
let version = 0;
function emit() {
  version++;
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function setOverride(id: string, o: Override) {
  overrides.set(id, { ...overrides.get(id), ...o });
  emit();
}
/** Current status/confidence for a problem: local override if any, else the server value. */
export function useProblemState(id: string, server: { status: ProblemStatus; confidence: number | null }) {
  useSyncExternalStore(subscribe, () => version, () => 0);
  const o = overrides.get(id);
  return { status: o?.status ?? server.status, confidence: o?.confidence !== undefined ? o.confidence : server.confidence };
}

export const CONFIDENCE: { value: number; label: string; hint: string }[] = [
  { value: 5, label: "Solved alone", hint: "solved alone" },
  { value: 4, label: "Struggled a bit", hint: "struggled a bit" },
  { value: 3, label: "Used a hint", hint: "needed a hint" },
  { value: 2, label: "Saw the solution", hint: "read the solution" },
  { value: 1, label: "Still unclear", hint: "still unclear" },
];

/** Refresh every view that depends on progress. */
function useRefreshProgress() {
  const { mutate } = useSWRConfig();
  return useCallback(
    () => mutate((key) => typeof key === "string" && /\/(topics|lists|tracking|problems|game)/.test(key), undefined, { revalidate: true }),
    [mutate],
  );
}

export function useTrack() {
  const { user } = useAuth();
  const refresh = useRefreshProgress();

  const celebrate = useCallback(
    (res: TrackResult, prev: ProblemStatus | undefined, origin?: { x: number; y: number }) => {
      if (res.state.status !== "solved" || prev === "solved") return;
      const goalHit = res.today_solved === res.daily_goal;
      chime(user?.settings);
      void confetti(origin, goalHit);
      if (goalHit) toast.success(`Daily goal done: ${res.daily_goal}/${res.daily_goal}. Streak ${res.streak.current} 🔥`);
      else if (res.today_solved === 1 && res.streak.current > 1) toast.success(`Streak alive: ${res.streak.current} days 🔥`);
    },
    [user?.settings],
  );

  const update = useCallback(
    async (
      problemId: string,
      body: { status?: ProblemStatus; confidence?: number | null; add_seconds?: number; own_answer?: string | null },
      opts: { prev?: ProblemStatus; origin?: { x: number; y: number }; silent?: boolean } = {},
    ) => {
      const before = overrides.get(problemId);
      if (body.status !== undefined || body.confidence !== undefined) setOverride(problemId, { status: body.status ?? before?.status, confidence: body.confidence });
      try {
        const res = await api<TrackResult>(`/tracking/problems/${problemId}`, { method: "PUT", body });
        setOverride(problemId, { status: res.state.status, confidence: res.state.confidence });
        if (!opts.silent) celebrate(res, opts.prev, opts.origin);
        void refresh();
        return res;
      } catch (e) {
        overrides.set(problemId, before ?? {});
        emit();
        toast.error(e instanceof ApiError ? e.detail : "Couldn't save");
        throw e;
      }
    },
    [celebrate, refresh],
  );

  return { update, celebrate, refresh };
}

/* ---------- timer ---------- */
type TimerCtx = {
  timer: Timer | null | undefined;
  start: (problemId: string) => Promise<void>;
  stop: (outcome?: ProblemStatus) => Promise<TrackResult | undefined>;
  discard: () => Promise<void>;
};
const TimerContext = createContext<TimerCtx | null>(null);

export function TimerProvider({ children }: { children: React.ReactNode }) {
  const { data: timer, mutate } = useApi<Timer | null>("/tracking/timer");
  const { celebrate, refresh } = useTrack();

  const value = useMemo<TimerCtx>(
    () => ({
      timer,
      start: async (problemId) => {
        try {
          const t = await api<Timer>(`/tracking/problems/${problemId}/timer`, { method: "POST" });
          await mutate(t, { revalidate: false });
          void refresh();
        } catch (e) {
          toast.error(e instanceof ApiError ? e.detail : "Couldn't start the timer");
        }
      },
      stop: async (outcome) => {
        const prev = timer ? overrides.get(timer.problem_id)?.status : undefined;
        try {
          const res = await api<TrackResult>("/tracking/timer/stop", { method: "POST", body: { outcome: outcome ?? null } });
          await mutate(null, { revalidate: false });
          setOverride(res.state.problem_id, { status: res.state.status, confidence: res.state.confidence });
          celebrate(res, prev);
          void refresh();
          return res;
        } catch (e) {
          toast.error(e instanceof ApiError ? e.detail : "Couldn't stop the timer");
        }
      },
      discard: async () => {
        await api("/tracking/timer", { method: "DELETE" });
        await mutate(null, { revalidate: false });
      },
    }),
    [timer, mutate, celebrate, refresh],
  );

  return <TimerContext.Provider value={value}>{children}</TimerContext.Provider>;
}

export function useTimer() {
  const ctx = useContext(TimerContext);
  if (!ctx) throw new Error("useTimer must be used inside <TimerProvider>");
  return ctx;
}

export function formatDuration(totalSeconds: number, withSeconds = false) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (withSeconds) return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  if (h) return `${h}h ${m}m`;
  return `${m}m`;
}
