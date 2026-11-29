"use client";

/** Drills on the user's own code: fill-in-the-blanks and Bug Hunt. */
import { Bug, Check, Code2, PencilLine, RotateCcw, X } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { EngineBadge } from "@/components/notes/notes";
import { DifficultyBadge } from "@/components/problems/badges";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { chime, confetti } from "@/lib/feedback";
import { formatDuration } from "@/lib/tracking";
import type { BlanksChallenge, BlanksCheck, BugHunt, BugHuntCheck, CodeProblem, ReviewResult, RevisionResult } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";
import { nextReviewText, Problemo, RateButtons, SessionHeader, useChallenge, useRefreshRevision, useSeconds, Waiting } from "./shared";

type Drill = "fill_blanks" | "bug_hunt";

const COPY: Record<Drill, { title: string; lead: string; icon: React.ElementType }> = {
  fill_blanks: { title: "fill in the blanks", lead: "Your own code, key lines hidden. Type them back.", icon: PencilLine },
  bug_hunt: { title: "bug hunt", lead: "One or two bugs get planted in your own code. Find the broken lines.", icon: Bug },
};

function Picker({ drill }: { drill: Drill }) {
  const { data, error } = useApi<CodeProblem[]>("/revision/code-problems");
  const { lead, title, icon: Icon } = COPY[drill];
  if (error) return <Problemo message="couldn't load your solutions." />;
  if (!data) return <Waiting label="Loading your solutions" />;
  if (data.length === 0)
    return (
      <Problemo message="no saved code yet. run an accepted solution in the editor, or add a code snippet to a note, then mark the problem solved." />
    );
  return (
    <div className="space-y-5 pt-2">
      <SessionHeader title={title} right={`${data.length} solutions`} />
      <GlassCard className="mx-auto max-w-3xl p-4 sm:p-6">
        <p className="mb-4 flex items-center gap-2 text-sm text-muted-foreground">
          <Icon className="size-4 text-primary" /> {lead}
        </p>
        <ul className="space-y-1">
          {data.map((c, i) => (
            <motion.li key={c.problem.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.025 }}>
              <Link href={`/revise?mode=${drill}&problem=${c.problem.id}`} className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-foreground/[0.05]">
                <Code2 className="size-4 shrink-0 text-function" />
                <span className="min-w-0 flex-1 truncate text-sm">{c.problem.title}</span>
                <span className="hidden font-mono text-[11px] text-muted-foreground sm:inline">
                  {c.language} · {c.lines} lines
                </span>
                <DifficultyBadge difficulty={c.problem.difficulty} />
              </Link>
            </motion.li>
          ))}
        </ul>
      </GlassCard>
    </div>
  );
}

const codeShell = "overflow-x-auto rounded-2xl bg-[#0b1020] py-3 font-mono text-xs leading-6 text-[#e6e9f2]";
const gutter = "w-10 shrink-0 select-none pr-3 text-right text-[#637089]";

/* ---------------- fill in the blanks ---------------- */
function FillBlanks({ problemId, onAgain }: { problemId: string; onAgain: () => void }) {
  const { user } = useAuth();
  const refresh = useRefreshRevision();
  const [seed] = useState(() => Math.floor(Math.random() * 1_000_000));
  const { data, error } = useChallenge<BlanksChallenge>(`/revision/fill-blanks/${problemId}?seed=${seed}`);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [check, setCheck] = useState<BlanksCheck | null>(null);
  const [saved, setSaved] = useState<ReviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const seconds = useSeconds(!check);

  if (error) return <Problemo message={error.detail} />;
  if (!data) return <Waiting label="Blanking your code" />;

  async function submit() {
    if (!data) return;
    setBusy(true);
    try {
      const res = await api<BlanksCheck>(`/revision/fill-blanks/${problemId}/check`, {
        method: "POST",
        body: { answers: Object.fromEntries(data.blanks.map((n) => [n, answers[n] ?? ""])) },
      });
      setCheck(res);
      if (res.suggested === "remembered") {
        chime(user?.settings);
        void confetti();
      }
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't check");
    } finally {
      setBusy(false);
    }
  }

  async function rate(result: RevisionResult) {
    setBusy(true);
    try {
      setSaved(await api<ReviewResult>("/revision/review", { method: "POST", body: { problem_id: problemId, mode: "fill_blanks", result, time_taken_seconds: seconds } }));
      void refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't save");
    } finally {
      setBusy(false);
    }
  }

  const filled = data.blanks.every((n) => answers[n]?.trim());

  return (
    <div className="space-y-5 pt-2">
      <SessionHeader title={COPY.fill_blanks.title} right={formatDuration(seconds, true)} />
      <GlassCard className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
        <h2 className="text-xl font-semibold tracking-tight">{data.problem.title}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!check) void submit();
          }}
          className="space-y-4"
        >
          <div className={codeShell}>
            {data.lines.map((line, i) => {
              const n = i + 1;
              if (line !== null)
                return (
                  <div key={n} className="flex pr-3">
                    <span className={gutter}>{n}</span>
                    <span className="whitespace-pre">{line}</span>
                  </div>
                );
              const r = check?.results.find((x) => x.line === n);
              // Keep the hidden line's indentation so the shape of the code stays readable.
              const prev = data.lines.slice(0, i).reverse().find((l) => l !== null && l.trim()) ?? "";
              const indent = prev.length - prev.trimStart().length + (/[{:]\s*$/.test(prev) ? 4 : 0);
              return (
                <div key={n} className="py-0.5 pr-3">
                  <div className="flex items-center">
                    <span className={gutter}>{n}</span>
                    <input
                      value={answers[n] ?? ""}
                      onChange={(e) => setAnswers((a) => ({ ...a, [n]: e.target.value }))}
                      readOnly={!!check}
                      spellCheck={false}
                      autoComplete="off"
                      autoCapitalize="off"
                      aria-label={`Missing line ${n}`}
                      placeholder="???"
                      style={{ marginLeft: `${indent}ch` }}
                      className={cn(
                        "h-7 min-w-0 flex-1 rounded-md border bg-white/[0.06] px-2 outline-none focus:border-[#a78bfa]",
                        !r && "border-white/15",
                        r?.correct && "border-[#a5e075]/70",
                        r && !r.correct && "border-[#ff6369]/70",
                      )}
                    />
                    {r && (r.correct ? <Check className="ml-2 size-4 text-[#a5e075]" /> : <X className="ml-2 size-4 text-[#ff6369]" />)}
                  </div>
                  {r && !r.correct && (
                    <div className="flex text-[#a5e075]">
                      <span className={gutter} />
                      <span className="whitespace-pre" style={{ marginLeft: `${indent}ch` }}>
                        {r.expected}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {!check && (
            <Button type="submit" loading={busy} disabled={!filled}>
              <Check /> Check
            </Button>
          )}
        </form>

        {check && !saved && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
            <p className="mb-2 text-sm text-muted-foreground">
              {check.results.filter((r) => r.correct).length}/{check.results.length} matched. If yours was just written differently, pick what&apos;s fair.
            </p>
            <RateButtons onRate={(r) => void rate(r)} disabled={busy} suggested={check.suggested} />
          </motion.div>
        )}
        {saved && <Finished text={nextReviewText(saved.next_review_at, saved.mastered)} onAgain={onAgain} drill="fill_blanks" />}
      </GlassCard>
    </div>
  );
}

/* ---------------- bug hunt ---------------- */
function Hunt({ problemId, onAgain }: { problemId: string; onAgain: () => void }) {
  const { user } = useAuth();
  const refresh = useRefreshRevision();
  const { data, error } = useChallenge<BugHunt>("/revision/bug-hunt", { problem_id: problemId });
  const [picked, setPicked] = useState<number[]>([]);
  const [check, setCheck] = useState<BugHuntCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const seconds = useSeconds(!!data && !check);

  if (error) return <Problemo message={error.detail} />;
  if (!data) return <Waiting label="Hiding bugs in your code" />;

  const toggle = (n: number) =>
    setPicked((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n].slice(-data.bug_count)));

  async function submit() {
    if (!data) return;
    setBusy(true);
    try {
      const res = await api<BugHuntCheck>(`/revision/bug-hunt/${data.challenge_id}/check`, { method: "POST", body: { lines: picked, time_taken_seconds: seconds } });
      setCheck(res);
      void refresh();
      if (res.found === res.total) {
        chime(user?.settings);
        void confetti();
      }
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't check");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5 pt-2">
      <SessionHeader title={COPY.bug_hunt.title} right={formatDuration(seconds, true)} />
      <GlassCard className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold tracking-tight">{data.problem.title}</h2>
          <EngineBadge engine={data.engine} />
        </div>
        <p className="text-sm text-muted-foreground">
          {data.bug_count === 1 ? "1 bug hidden. Click the broken line." : `${data.bug_count} bugs hidden. Click the broken lines.`}
        </p>
        <div className={codeShell}>
          {data.code.split("\n").map((line, i) => {
            const n = i + 1;
            const bug = check?.bugs.find((b) => b.line === n);
            const on = picked.includes(n);
            return (
              <div key={n}>
                <button
                  type="button"
                  disabled={!!check}
                  onClick={() => toggle(n)}
                  aria-pressed={on}
                  className={cn(
                    "flex w-full pr-3 text-left transition-colors enabled:hover:bg-white/[0.07]",
                    on && !check && "bg-[#ff6369]/20",
                    bug && (bug.found ? "bg-[#a5e075]/15" : "bg-[#ff6369]/20"),
                    check && on && !bug && "bg-[#f78c6c]/15",
                  )}
                >
                  <span className={gutter}>{on && !check ? "●" : n}</span>
                  <span className="whitespace-pre">{line || " "}</span>
                </button>
                {bug && (
                  <div className="flex border-l-2 border-[#a5e075]/60 bg-white/[0.04] py-1 pr-3">
                    <span className={gutter}>fix</span>
                    <span>
                      <span className="whitespace-pre text-[#a5e075]">{bug.original}</span>
                      <span className="block font-sans text-[#aab3c5]">{bug.explanation}</span>
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {!check ? (
          <Button onClick={submit} loading={busy} disabled={picked.length === 0}>
            <Bug /> Squash {picked.length}/{data.bug_count}
          </Button>
        ) : (
          <Finished text={check.found === check.total ? "You caught every bug. 🐛✓" : `Found ${check.found} of ${check.total}.`} onAgain={onAgain} drill="bug_hunt" />
        )}
      </GlassCard>
    </div>
  );
}

function Finished({ text, onAgain, drill }: { text: string; onAgain: () => void; drill: Drill }) {
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-center gap-2">
      <p className="mr-auto text-sm font-medium" role="status">
        {text}
      </p>
      <Button variant="glass" size="sm" onClick={onAgain}>
        <RotateCcw /> Same problem
      </Button>
      <Button asChild size="sm">
        <Link href={`/revise?mode=${drill}`}>Pick another</Link>
      </Button>
    </motion.div>
  );
}

export function CodeDrill({ drill, problemId }: { drill: Drill; problemId: string | null }) {
  const [round, setRound] = useState(0);
  if (!problemId) return <Picker drill={drill} />;
  // A new key remounts the drill, which fetches a fresh challenge.
  const Screen = drill === "fill_blanks" ? FillBlanks : Hunt;
  return <Screen key={`${problemId}-${round}`} problemId={problemId} onAgain={() => setRound((r) => r + 1)} />;
}
