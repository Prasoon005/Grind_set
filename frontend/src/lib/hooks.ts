"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/**
 * Loading rule (spec §6): show nothing for the first 300 ms to avoid flicker.
 * Returns "none" | "short" (300ms-2s: skeleton/small loader) | "long" (>2s: tips, animations, progress).
 */
export function useLoadingPhase(loading: boolean): "none" | "short" | "long" {
  const [phase, setPhase] = useState<"none" | "short" | "long">("none");
  const [prevLoading, setPrevLoading] = useState(loading);
  if (loading !== prevLoading) {
    // Reset during render when a new wait starts/ends (React's "adjust state on prop change" pattern).
    setPrevLoading(loading);
    setPhase("none");
  }
  useEffect(() => {
    if (!loading) return;
    const t1 = setTimeout(() => setPhase("short"), 300);
    const t2 = setTimeout(() => setPhase("long"), 2000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [loading]);
  return loading ? phase : "none";
}

function subscribeReducedMotion(cb: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

export function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

function subscribeMotionAttr(cb: () => void) {
  const obs = new MutationObserver(cb);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
  return () => obs.disconnect();
}

/** False when the user turned Motion off in settings or the OS asks for reduced motion. */
export function useMotionEnabled() {
  const reduced = usePrefersReducedMotion();
  const attrOn = useSyncExternalStore(
    subscribeMotionAttr,
    () => document.documentElement.dataset.motion !== "off",
    () => true,
  );
  return attrOn && !reduced;
}

export function useIsMac() {
  return useSyncExternalStore(noopSubscribe, () => /Mac|iPhone|iPad/.test(navigator.platform), () => false);
}

/** True only after hydration (for UI that depends on client-only values like the resolved theme). */
export function useMounted() {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

/* ---------- persisted boolean flags (localStorage / sessionStorage) ---------- */
const FLAG_EVENT = "grindset:flag";

function subscribeFlags(cb: () => void) {
  window.addEventListener(FLAG_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(FLAG_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useStoredFlag(key: string, storage: "local" | "session" = "local"): [boolean, (v: boolean) => void] {
  const store = () => (storage === "local" ? window.localStorage : window.sessionStorage);
  const value = useSyncExternalStore(subscribeFlags, () => store().getItem(key) === "1", () => false);
  const set = useCallback(
    (v: boolean) => {
      (storage === "local" ? window.localStorage : window.sessionStorage).setItem(key, v ? "1" : "0");
      window.dispatchEvent(new Event(FLAG_EVENT));
    },
    [key, storage],
  );
  return [value, set];
}

/** Persisted number (pane sizes, text size, speech rate) in localStorage. */
export function useStoredNumber(key: string, initial: number): [number, (v: number) => void] {
  const raw = useSyncExternalStore(subscribeFlags, () => window.localStorage.getItem(key), () => null);
  const value = raw === null || Number.isNaN(Number(raw)) ? initial : Number(raw);
  const set = useCallback(
    (v: number) => {
      window.localStorage.setItem(key, String(v));
      window.dispatchEvent(new Event(FLAG_EVENT));
    },
    [key],
  );
  return [value, set];
}
