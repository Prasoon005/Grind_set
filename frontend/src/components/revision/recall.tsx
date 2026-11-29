"use client";

/** Revise-only mode: recall the approach first (~2 min), then reveal your notes and rate yourself. */
import { Eye, NotebookPen, RotateCcw, TriangleAlert } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CodeBlock, StructuredView } from "@/components/notes/notes";
import { ProgressRing } from "@/components/problems/progress-ring";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { InlineLoader } from "@/components/ui/loaders";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { chime, click, confetti, timerTone } from "@/lib/feedback";
import { useMotionEnabled } from "@/lib/hooks";
import { formatDuration } from "@/lib/tracking";
import type { QueueItem, Reveal, ReviewResult, RevisionMode, RevisionResult } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { nextReviewText, ProblemHeading, Problemo, RateButtons, RESULTS, SessionHeader, useChallenge, useKeys, useRefreshRevision, useSeconds, Waiting } from "./shared";

const RECALL_SECONDS = 120;

const TITLES: Partial<Record<RevisionMode, string>> = {
  revise2: "revise 2",
  spaced: "due today",
  topic: "topic revision",
  revise_only: "revise",
};

const EMPTY: Partial<Record<RevisionMode, string>> = {
  revise2: "nothing solved yet. solve a couple of problems, then come back.",
  spaced: "nothing due today. clean slate.",
  topic: "no solved problems in this topic yet.",
};

function Revealed({ problemId }: { problemId: string }) {
  const { data, error } = useApi<Reveal>(`/revision/reveal/${problemId}`, { keepPreviousData: false });
  if (error) return <p className="text-sm text-destructive">Couldn&apos;t load your notes.</p>;
  if (!data) return <InlineLoader label="opening your notes" />;
  const nothing = !data.notes.length && !data.own_answer && !data.code && !data.mistakes.length;
  return (
    <div className="space-y-5">
      {data.topics.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {data.topics.map((t) => (
            <span key={t.slug} className="rounded-full bg-keyword/10 px-2.5 py-1 font-mono text-[11px] text-keyword">
              #{t.slug}
            </span>
          ))}
        </div>
      )}
      {data.notes.map((n) => (
        <div key={n.id} className="rounded-2xl bg-foreground/[0.04] p-4">
          {n.structured ? <StructuredView s={n.structured} /> : <p className="whitespace-pre-wrap text-sm">{n.raw_text}</p>}
        </div>
      ))}
      {data.own_answer && data.code?.source !== "answer" && (
        <div>
          <p className="mb-1 font-mono text-[11px] text-comment">{"// your answer"}</p>
          <p className="whitespace-pre-wrap font-mono text-sm">{data.own_answer}</p>
        </div>
      )}
      {data.code && (
        <div>
          <p className="font-mono text-[11px] text-comment">{"// your code"}</p>
          <CodeBlock code={data.code.code} language={data.code.language} />
        </div>
      )}
      {data.mistakes.length > 0 && (
        <ul className="space-y-1.5">
          {data.mistakes.map((m) => (
            <li key={m} className="flex gap-2 text-sm">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" /> {m}
            </li>
          ))}
        </ul>
      )}
      {nothing && (
        <p className="text-sm text-muted-foreground">
          No notes or code saved for this one.{" "}
          <Link href={`/editor?problem=${problemId}`} className="inline-flex items-center gap-1 text-primary hover:underline">
            <NotebookPen className="size-3.5" /> Write a quick note
          </Link>{" "}
          so future you has something to check against.
        </p>
      )}
    </div>
  );
}

function RecallCard({ item, mode, onDone }: { item: QueueItem; mode: RevisionMode; onDone: (result: RevisionResult, res: ReviewResult) => void }) {
  const { user } = useAuth();
  const motionOn = useMotionEnabled();
  const [revealed, setRevealed] = useState(false);
  const [recallTime, setRecallTime] = useState(0);
  const [saving, setSaving] = useState(false);
  const seconds = useSeconds(!revealed);
  const left = Math.max(0, RECALL_SECONDS - seconds);

  const reveal = useCallback(() => {
    if (revealed) return;
    setRecallTime(seconds);
    setRevealed(true);
    click(user?.settings);
  }, [revealed, seconds, user?.settings]);

  // A soft tone once, when the two minutes run out.
  const timeUp = !revealed && left === 0;
  const settings = user?.settings;
  useEffect(() => {
    if (timeUp) timerTone(settings);
  }, [timeUp]); // eslint-disable-line react-hooks/exhaustive-deps -- once per card, not on settings changes

  const rate = useCallback(
    async (result: RevisionResult) => {
      if (!revealed || saving) return;
      setSaving(true);
      try {
        const res = await api<ReviewResult>("/revision/review", {
          method: "POST",
          body: { problem_id: item.problem.id, mode, result, time_taken_seconds: recallTime },
        });
        toast(nextReviewText(res.next_review_at, res.mastered));
        onDone(result, res);
      } catch (e) {
        toast.error(e instanceof ApiError ? e.detail : "Couldn't save");
        setSaving(false);
      }
    },
    [revealed, saving, item.problem.id, mode, recallTime, onDone],
  );

  useKeys(useMemo(() => ({ " ": reveal, "1": () => void rate("forgot"), "2": () => void rate("partial"), "3": () => void rate("remembered") }), [reveal, rate]));

  return (
    <motion.div
      initial={motionOn ? { opacity: 0, x: 80, rotate: 4 } : { opacity: 0 }}
      animate={{ opacity: 1, x: 0, rotate: 0 }}
      exit={motionOn ? { opacity: 0, x: -80, rotate: -4 } : { opacity: 0 }}
      transition={{ type: "spring", stiffness: 280, damping: 30 }}
      className="mx-auto max-w-3xl"
    >
      <GlassCard className="space-y-6 p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <ProblemHeading problem={item.problem} />
          </div>
          {!revealed && (
            <ProgressRing value={left} total={RECALL_SECONDS} size={72} stroke={5} color={left === 0 ? "var(--destructive)" : "var(--primary)"}>
              <span className="font-mono text-sm tabular-nums">{formatDuration(left, true)}</span>
            </ProgressRing>
          )}
        </div>

        {item.reasons.length > 0 && <p className="font-mono text-[11px] text-comment">{`// why this one: ${item.reasons.join(" · ")}`}</p>}

        {!revealed ? (
          <div className="space-y-4 text-center">
            <p className="text-muted-foreground">{left > 0 ? "Recall the pattern, key idea and complexity without peeking." : "Time's up. Now check what you remembered."}</p>
            <Button size="lg" onClick={reveal}>
              <Eye /> Reveal <span className="font-mono text-[10px] opacity-60">space</span>
            </Button>
          </div>
        ) : (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
            <Revealed problemId={item.problem.id} />
            <div>
              <p className="mb-2 text-center text-sm text-muted-foreground">How much did you remember?</p>
              <RateButtons onRate={(r) => void rate(r)} disabled={saving} />
            </div>
          </motion.div>
        )}
      </GlassCard>
    </motion.div>
  );
}

export function RecallSession({ mode, topic, problemId, onAgain }: { mode: RevisionMode; topic: string | null; problemId: string | null; onAgain: () => void }) {
  const { user } = useAuth();
  const refresh = useRefreshRevision();
  const { data: queue, error } = useChallenge<QueueItem[]>("/revision/queue", { mode, topic, problem_id: problemId });
  const [index, setIndex] = useState(0);
  const [done, setDone] = useState<{ title: string; result: RevisionResult; next: ReviewResult }[]>([]);
  const title = `${TITLES[mode] ?? "revise"}${topic ? ` ${topic}` : ""}`;

  if (error) return <Problemo message={error.detail ?? "couldn't build the queue."} />;
  if (!queue) return <Waiting label="Building your queue" />;
  if (queue.length === 0) return <Problemo message={EMPTY[mode] ?? "nothing to revise here."} />;

  const item = queue[index];
  const finished = index >= queue.length;

  return (
    <div className="space-y-5 overflow-x-clip pt-2">
      <SessionHeader title={title} right={finished ? "done" : `${index + 1} / ${queue.length}`} />
      <AnimatePresence mode="wait">
        {!finished ? (
          <RecallCard
            key={item.problem.id}
            item={item}
            mode={mode}
            onDone={(result, res) => {
              setDone((d) => [...d, { title: item.problem.title, result, next: res }]);
              setIndex((i) => i + 1);
              void refresh();
              if (index + 1 === queue.length) {
                chime(user?.settings);
                void confetti();
              }
            }}
          />
        ) : (
          <motion.div key="summary" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-3xl">
            <GlassCard className="space-y-5 p-6 sm:p-8">
              <h2 className="text-2xl font-semibold tracking-tight">
                Session done. <span className="text-gradient">{done.filter((d) => d.result === "remembered").length}/{done.length} remembered.</span>
              </h2>
              <ul className="space-y-1.5">
                {done.map((d) => {
                  const r = RESULTS.find((x) => x.id === d.result)!;
                  return (
                    <li key={d.title} className="flex flex-wrap items-center gap-2 rounded-xl bg-foreground/[0.04] px-3 py-2 text-sm">
                      <r.icon className={`size-4 ${r.className.split(" ")[1]}`} />
                      <span className="min-w-0 flex-1 truncate">{d.title}</span>
                      <span className="font-mono text-[11px] text-muted-foreground">{nextReviewText(d.next.next_review_at, d.next.mastered)}</span>
                    </li>
                  );
                })}
              </ul>
              <p className="font-mono text-xs text-muted-foreground">
                revised today: {done.at(-1)?.next.revised_today ?? 0} · streak: {done.at(-1)?.next.streak ?? 0} days
              </p>
              <div className="flex flex-wrap gap-2">
                {mode !== "revise_only" && (
                  <Button onClick={onAgain}>
                    <RotateCcw /> {mode === "revise2" ? "2 more" : "Go again"}
                  </Button>
                )}
                <Button asChild variant="glass">
                  <Link href="/revise">Back to revision</Link>
                </Button>
              </div>
            </GlassCard>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
