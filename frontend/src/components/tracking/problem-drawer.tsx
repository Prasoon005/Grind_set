"use client";

import { Brain, Building2, CalendarClock, Clock, Code2, Lock, NotebookPen, Play, Repeat, Square, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Videos } from "@/components/analytics/videos";
import { useRemember } from "@/components/layout/shortcuts";
import { DifficultyBadge, PlatformLink } from "@/components/problems/badges";
import { ShareButton } from "@/components/social/dialogs";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/loaders";
import { useAuth } from "@/lib/auth";
import { click, originOf } from "@/lib/feedback";
import { STATUS } from "@/lib/problem-meta";
import { CONFIDENCE, formatDuration, useProblemState, useTimer, useTrack } from "@/lib/tracking";
import type { Problem, ProblemStatus, TrackState } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";
import { useElapsed } from "./timer-pill";

const DrawerContext = createContext<{ open: (p: Problem) => void }>({ open: () => {} });
export const useProblemDrawer = () => useContext(DrawerContext);

const STATUSES: ProblemStatus[] = ["todo", "attempted", "stuck", "revise_later", "solved"];

function Stat({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-foreground/[0.04] px-3.5 py-3">
      <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <Icon className="size-3.5" /> {label}
      </p>
      <p className="mt-1 font-mono text-sm">{value}</p>
    </div>
  );
}

const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—");

function DrawerBody({ problem, onClose }: { problem: Problem; onClose: () => void }) {
  const { user } = useAuth();
  const { data: detail, mutate } = useApi<TrackState>(`/tracking/problems/${problem.id}`);
  const { status, confidence } = useProblemState(problem.id, { status: detail?.status ?? problem.status, confidence: detail?.confidence ?? problem.confidence });
  const { update } = useTrack();
  const { timer, start, stop } = useTimer();
  const running = timer?.problem_id === problem.id;
  const elapsed = useElapsed(running ? timer?.started_at : null);
  const [answer, setAnswer] = useState<string | null>(null);
  useRemember(user?.id, problem);
  const [saving, setSaving] = useState(false);
  const solveBtn = useRef<HTMLButtonElement>(null);

  const answerValue = answer ?? detail?.own_answer ?? "";
  const dirty = answer !== null && answer !== (detail?.own_answer ?? "");

  const setStatus = async (s: ProblemStatus) => {
    click(user?.settings);
    const res = await update(problem.id, { status: s }, { prev: status, origin: originOf(solveBtn.current) }).catch(() => null);
    if (res) void mutate(res.state, { revalidate: false });
  };
  const setConfidence = async (c: number) => {
    const res = await update(problem.id, { confidence: c === confidence ? null : c }, { silent: true }).catch(() => null);
    if (res) void mutate(res.state, { revalidate: false });
  };
  const saveAnswer = async () => {
    setSaving(true);
    const res = await update(problem.id, { own_answer: answerValue }, { silent: true }).catch(() => null);
    setSaving(false);
    if (res) {
      void mutate(res.state, { revalidate: false });
      setAnswer(null);
    }
  };

  const totalSeconds = (detail?.total_time_seconds ?? 0) + (running ? elapsed : 0);

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-3 border-b px-6 pb-5 pt-6">
        <div className="flex flex-wrap items-center gap-2">
          <DifficultyBadge difficulty={problem.difficulty} rating={problem.rating} />
          {problem.paid && (
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-number">
              <Lock className="size-3" /> premium
            </span>
          )}
        </div>
        <h2 className="pr-8 text-2xl font-semibold tracking-tight">{problem.title}</h2>
        <div className="flex flex-wrap gap-2">
          {problem.links.map((l) => (
            <PlatformLink key={l.url} platform={l.platform} url={l.url} />
          ))}
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button asChild size="sm">
            <Link href={`/editor?problem=${problem.id}`}>
              <Code2 /> Open in editor
            </Link>
          </Button>
          <Button asChild size="sm" variant="glass">
            <Link href={`/editor?problem=${problem.id}`} onClick={() => sessionStorage.setItem("grindset:editor-tab", "notes")}>
              <NotebookPen /> Notes
            </Link>
          </Button>
          {!problem.is_custom && <ShareButton problemId={problem.id} title={problem.title} />}
          {(status === "solved" || status === "revise_later") && (
            <Button asChild size="sm" variant="glass">
              <Link href={`/revise?mode=revise_only&problem=${problem.id}`} onClick={onClose}>
                <Brain /> Revise
              </Link>
            </Button>
          )}
        </div>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
        {/* status */}
        <section>
          <p className="mb-2 font-mono text-[11px] text-comment">{"// status"}</p>
          <div className="grid grid-cols-5 gap-1 rounded-2xl bg-foreground/[0.04] p-1">
            {STATUSES.map((s) => (
              <button
                key={s}
                ref={s === "solved" ? solveBtn : undefined}
                onClick={() => setStatus(s)}
                className={cn("relative rounded-xl px-1 py-2 text-xs transition-colors", s === status ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
              >
                {s === status && <motion.span layoutId="drawer-status" className="absolute inset-0 rounded-xl bg-[var(--glass-fill-strong)] shadow-[inset_0_1px_0_var(--glass-highlight)]" transition={{ type: "spring", stiffness: 450, damping: 34 }} />}
                <span className="relative flex flex-col items-center gap-1">
                  <span className={cn("size-2 rounded-full", STATUS[s].dot)} />
                  {STATUS[s].label}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* confidence */}
        <AnimatePresence initial={false}>
          {status === "solved" && (
            <motion.section initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <p className="mb-2 font-mono text-[11px] text-comment">{"// how did it go?"}</p>
              <div className="flex flex-wrap gap-1.5">
                {CONFIDENCE.map((c) => (
                  <motion.button
                    key={c.value}
                    whileTap={{ scale: 0.94 }}
                    onClick={() => setConfidence(c.value)}
                    title={c.hint}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors",
                      confidence === c.value ? "border-string/50 bg-string/15 text-foreground" : "border-[var(--glass-border)] text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span className="font-mono text-string">{c.value}</span> {c.label}
                  </motion.button>
                ))}
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {/* timer */}
        <section className="flex items-center justify-between gap-4 rounded-3xl bg-foreground/[0.04] p-4">
          <div>
            <p className="font-mono text-[11px] text-comment">{running ? "// timer running" : "// solve timer"}</p>
            <p className={cn("font-mono text-3xl font-semibold tabular-nums", running && "text-function")}>{formatDuration(running ? elapsed : 0, true)}</p>
          </div>
          {running ? (
            <div className="flex gap-2">
              <Button variant="glass" size="sm" onClick={() => stop()}>
                <Square /> Stop
              </Button>
              <Button size="sm" onClick={() => stop("solved")}>
                Solved
              </Button>
            </div>
          ) : (
            <Button size="sm" onClick={() => start(problem.id)}>
              <Play /> Start
            </Button>
          )}
        </section>

        {/* stats */}
        <section className="grid grid-cols-2 gap-2">
          {detail ? (
            <>
              <Stat icon={Repeat} label="Attempts" value={detail.attempts} />
              <Stat icon={Clock} label="Time spent" value={formatDuration(totalSeconds)} />
              <Stat icon={CalendarClock} label="First solved" value={fmtDate(detail.first_solved_at)} />
              <Stat icon={CalendarClock} label="Next revision" value={fmtDate(detail.next_review_at)} />
            </>
          ) : (
            Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-2xl" />)
          )}
        </section>
        {detail?.synced_from && <p className="font-mono text-[11px] text-muted-foreground">{`// synced from ${detail.synced_from}`}</p>}

        {/* own answer */}
        <section>
          <p className="mb-2 font-mono text-[11px] text-comment">{"// your answer"}</p>
          <textarea
            value={answerValue}
            onChange={(e) => setAnswer(e.target.value)}
            rows={6}
            placeholder="approach, code, or the trick you want to remember..."
            className="w-full resize-y rounded-2xl border border-input bg-[var(--glass-fill)] px-4 py-3 font-mono text-sm outline-none placeholder:text-muted-foreground/60 focus-visible:border-primary/60 focus-visible:ring-4 focus-visible:ring-primary/15"
          />
          <AnimatePresence>
            {dirty && (
              <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-2 flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setAnswer(null)}>
                  Cancel
                </Button>
                <Button size="sm" loading={saving} onClick={saveAnswer}>
                  Save
                </Button>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        <Videos problemId={problem.id} />

        {/* topics + companies */}
        {problem.topics.length > 0 && (
          <section className="flex flex-wrap gap-1.5">
            {problem.topics.map((t) => (
              <Link key={t.slug} href={`/topics/${t.slug}`} className="rounded-full bg-foreground/[0.05] px-2.5 py-1 font-mono text-[11px] text-muted-foreground hover:text-foreground">
                #{t.slug}
              </Link>
            ))}
          </section>
        )}
        {problem.companies.length > 0 && (
          <p className="flex items-start gap-1.5 text-xs capitalize text-muted-foreground">
            <Building2 className="mt-0.5 size-3.5 shrink-0" /> {problem.companies.join(", ").replaceAll("-", " ")}
          </p>
        )}
      </div>
    </div>
  );
}

export function ProblemDrawerProvider({ children }: { children: React.ReactNode }) {
  const [problem, setProblem] = useState<Problem | null>(null);
  const open = useCallback((p: Problem) => setProblem(p), []);
  const close = useCallback(() => setProblem(null), []);

  useEffect(() => {
    if (!problem) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [problem, close]);

  return (
    <DrawerContext.Provider value={{ open }}>
      {children}
      <AnimatePresence>
        {problem && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[3px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close} />
            <motion.aside
              role="dialog"
              aria-label={problem.title}
              initial={{ x: "105%" }}
              animate={{ x: 0 }}
              exit={{ x: "105%" }}
              transition={{ type: "spring", stiffness: 340, damping: 36 }}
              className="glass-strong fixed inset-y-3 right-3 z-50 w-[calc(100vw-1.5rem)] max-w-md overflow-hidden rounded-3xl"
            >
              <button onClick={close} className="absolute right-4 top-4 z-10 rounded-full p-1.5 text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground" aria-label="Close">
                <X className="size-4" />
              </button>
              <DrawerBody key={problem.id} problem={problem} onClose={close} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </DrawerContext.Provider>
  );
}
