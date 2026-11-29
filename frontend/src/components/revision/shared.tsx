"use client";

import { ArrowLeft, Check, Meh, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { DifficultyBadge, PlatformLink } from "@/components/problems/badges";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { Skeleton, TipCard } from "@/components/ui/loaders";
import { api, ApiError } from "@/lib/api";
import { useLoadingPhase } from "@/lib/hooks";
import type { RevisionProblem, RevisionResult } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Refresh every view that a review changes (dashboard, lists, revision overview). */
export function useRefreshRevision() {
  const { mutate } = useSWRConfig();
  return useCallback(
    () => mutate((k) => typeof k === "string" && /\/(revision\/(overview|code-problems)|tracking|problems|game)/.test(k), undefined, { revalidate: true }),
    [mutate],
  );
}

/**
 * One challenge per mount (queue, bug hunt, flash deck): never reused from cache, never silently refetched.
 * `body` turns it into a POST.
 */
export function useChallenge<T>(path: string | null, body?: unknown) {
  const [nonce] = useState(() => Math.random().toString(36).slice(2));
  return useSWR<T, ApiError>(
    path ? ["challenge", path, JSON.stringify(body ?? null), nonce] : null,
    () => api<T>(path!, body === undefined ? undefined : { method: "POST", body }),
    { revalidateOnFocus: false, revalidateIfStale: false, revalidateOnReconnect: false, shouldRetryOnError: false },
  );
}

/** Seconds since mount, ticking once a second. */
export function useSeconds(running = true) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [running]);
  return seconds;
}

/** Single-key shortcuts; ignored while typing in a field. */
export function useKeys(handlers: Record<string, () => void>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [role=dialog], [cmdk-root]")) return;
      if (e.key === " " && el.closest("button, a")) return; // space already activates it
      const h = handlers[e.key];
      if (h) {
        e.preventDefault();
        h();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handlers]);
}

export function Waiting({ label }: { label: string }) {
  const phase = useLoadingPhase(true);
  if (phase === "none") return null;
  return (
    <div className="mx-auto max-w-2xl space-y-3" role="status" aria-label={label}>
      <Skeleton className="h-56 rounded-3xl" />
      {phase === "long" && <TipCard />}
    </div>
  );
}

export function Problemo({ message }: { message: React.ReactNode }) {
  return (
    <GlassCard className="mx-auto max-w-2xl p-8 text-center">
      <p className="font-mono text-sm text-muted-foreground">
        <span className="text-function">&gt;</span> {message}
      </p>
      <Button asChild variant="glass" className="mt-5">
        <Link href="/revise">
          <ArrowLeft /> Back to revision
        </Link>
      </Button>
    </GlassCard>
  );
}

export function SessionHeader({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <div className="mx-auto flex max-w-3xl items-center gap-3">
      <Link href="/revise" className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground" aria-label="Back to revision">
        <ArrowLeft className="size-4" />
      </Link>
      <h1 className="font-mono text-sm">
        <span className="text-function">&gt;</span> {title}
      </h1>
      <span className="ml-auto font-mono text-xs text-muted-foreground">{right}</span>
    </div>
  );
}

export function ProblemHeading({ problem }: { problem: RevisionProblem }) {
  return (
    <div className="space-y-2.5">
      <DifficultyBadge difficulty={problem.difficulty} />
      <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{problem.title}</h2>
      <div className="flex flex-wrap gap-2">
        {problem.links.map((l) => (
          <PlatformLink key={l.url} platform={l.platform} url={l.url} />
        ))}
      </div>
    </div>
  );
}

export const RESULTS: { id: RevisionResult; label: string; key: string; icon: React.ElementType; className: string }[] = [
  { id: "forgot", label: "Forgot", key: "1", icon: X, className: "border-destructive/40 text-destructive hover:bg-destructive/10" },
  { id: "partial", label: "Partly", key: "2", icon: Meh, className: "border-number/40 text-number hover:bg-number/10" },
  { id: "remembered", label: "Remembered", key: "3", icon: Check, className: "border-string/40 text-string hover:bg-string/10" },
];

export function RateButtons({ onRate, disabled, suggested }: { onRate: (r: RevisionResult) => void; disabled?: boolean; suggested?: RevisionResult }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {RESULTS.map((r) => (
        <button
          key={r.id}
          disabled={disabled}
          onClick={() => onRate(r.id)}
          className={cn(
            "flex flex-col items-center gap-1 rounded-2xl border px-2 py-3 text-sm font-medium transition-all duration-200 hover:-translate-y-px active:scale-[0.97] disabled:opacity-50",
            r.className,
            suggested === r.id && "bg-foreground/[0.07] ring-2 ring-current",
          )}
        >
          <r.icon className="size-5" />
          {r.label}
          <span className="font-mono text-[10px] opacity-60">key {r.key}</span>
        </button>
      ))}
    </div>
  );
}

export function nextReviewText(next: string | null, mastered: boolean) {
  if (mastered) return "Mastered. No more scheduled reviews.";
  if (!next) return "Saved.";
  return `Next review: ${new Date(next).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}`;
}
