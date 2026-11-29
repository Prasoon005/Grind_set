"use client";

/** See the problem, pick the pattern in 30 seconds. Statements live on the platform (we only store links). */
import { RotateCcw, Zap } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { chime, click, confetti } from "@/lib/feedback";
import type { FlashAnswer, FlashCard } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ProblemHeading, Problemo, SessionHeader, useChallenge, useKeys, useRefreshRevision, useSeconds, Waiting } from "./shared";

const LIMIT = 30;

function Card({ card, onNext, last }: { card: FlashCard; onNext: (correct: boolean) => void; last: boolean }) {
  const { user } = useAuth();
  const settings = user?.settings;
  const [choice, setChoice] = useState<string | null>(null);
  const [answer, setAnswer] = useState<FlashAnswer | null>(null);
  const [locked, setLocked] = useState(false);
  const sent = useRef(false);
  const seconds = useSeconds(!locked);
  const left = Math.max(0, LIMIT - seconds);

  const submit = useCallback(
    async (slug: string | null) => {
      if (sent.current) return;
      sent.current = true;
      setLocked(true);
      setChoice(slug);
      try {
        const res = await api<FlashAnswer>("/revision/pattern-flash/answer", {
          method: "POST",
          body: { problem_id: card.problem.id, choice: slug, time_taken_seconds: Math.min(seconds, LIMIT) },
        });
        setAnswer(res);
        if (res.correct) chime(settings);
        else click(settings);
      } catch (e) {
        toast.error(e instanceof ApiError ? e.detail : "Couldn't check");
        sent.current = false;
        setLocked(false);
      }
    },
    [card.problem.id, seconds, settings],
  );

  // Time up: submit "no answer" once.
  const expired = left === 0 && !locked;
  useEffect(() => {
    if (!expired) return;
    const t = setTimeout(() => void submit(null), 0);
    return () => clearTimeout(t);
  }, [expired, submit]);

  const next = useCallback(() => answer && onNext(answer.correct), [answer, onNext]);
  useKeys(
    useMemo(
      () => ({
        ...Object.fromEntries(card.options.map((o, i) => [String(i + 1), () => void submit(o.slug)])),
        Enter: next,
      }),
      [card.options, submit, next],
    ),
  );

  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} transition={{ duration: 0.25 }} className="mx-auto max-w-3xl">
      <GlassCard className="space-y-5 p-6 sm:p-8">
        <div className="h-1.5 overflow-hidden rounded-full bg-foreground/[0.07]" role="timer" aria-label={`${left} seconds left`}>
          <div
            className={cn("h-full rounded-full transition-[width] duration-1000 ease-linear", left <= 10 ? "bg-destructive" : "bg-primary")}
            style={{ width: `${(left / LIMIT) * 100}%` }}
          />
        </div>
        <ProblemHeading problem={card.problem} />
        <p className="text-sm text-muted-foreground">Which pattern fits? Open the link if you need the statement; the timer keeps running.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {card.options.map((o, i) => {
            const right = answer?.patterns.some((p) => p.slug === o.slug);
            const wrong = answer && choice === o.slug && !right;
            return (
              <motion.button
                key={o.slug}
                whileTap={{ scale: 0.97 }}
                animate={wrong ? { x: [0, -8, 8, -5, 5, 0] } : { x: 0 }}
                disabled={locked}
                onClick={() => void submit(o.slug)}
                className={cn(
                  "flex items-center gap-3 rounded-2xl border border-[var(--glass-border)] bg-foreground/[0.03] px-4 py-3.5 text-left text-sm transition-colors enabled:hover:bg-foreground/[0.07]",
                  choice === o.slug && !answer && "border-primary/60",
                  right && "border-string/60 bg-string/15",
                  wrong && "border-destructive/60 bg-destructive/10",
                )}
              >
                <span className="font-mono text-xs text-muted-foreground">{i + 1}</span>
                {o.name}
              </motion.button>
            );
          })}
        </div>
        {answer && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="mr-auto text-sm" role="status">
              {answer.correct ? "Correct. ⚡" : `${choice ? "Not quite." : "Time up."} Pattern: ${answer.patterns.map((p) => p.name).join(", ")}`}
            </p>
            <Button onClick={next} autoFocus>
              {last ? "See score" : "Next"}
            </Button>
          </div>
        )}
      </GlassCard>
    </motion.div>
  );
}

function Deck({ onAgain }: { onAgain: () => void }) {
  const { user } = useAuth();
  const refresh = useRefreshRevision();
  const { data: cards, error } = useChallenge<FlashCard[]>("/revision/pattern-flash?count=10");
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);

  if (error) return <Problemo message={error.detail} />;
  if (!cards) return <Waiting label="Shuffling cards" />;
  if (cards.length === 0) return <Problemo message="no tagged problems yet. import the question bank first." />;

  const finished = index >= cards.length;

  return (
    <div className="space-y-5 pt-2">
      <SessionHeader title="pattern flash" right={finished ? "done" : `${index + 1} / ${cards.length} · score ${score}`} />
      <AnimatePresence mode="wait">
        {!finished ? (
          <Card
            key={cards[index].problem.id}
            card={cards[index]}
            last={index === cards.length - 1}
            onNext={(correct) => {
              setScore((s) => s + (correct ? 1 : 0));
              setIndex((i) => i + 1);
              if (index === cards.length - 1) {
                void refresh();
                if (score + (correct ? 1 : 0) >= cards.length * 0.7) {
                  chime(user?.settings);
                  void confetti();
                }
              }
            }}
          />
        ) : (
          <motion.div key="score" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="mx-auto max-w-3xl">
            <GlassCard className="space-y-4 p-8 text-center">
              <Zap className="mx-auto size-8 text-number" />
              <p className="font-mono text-5xl font-semibold">
                {score}
                <span className="text-xl text-muted-foreground">/{cards.length}</span>
              </p>
              <p className="text-muted-foreground">{score >= cards.length * 0.7 ? "Pattern radar on point." : "Spotting patterns takes practice. One more round?"}</p>
              <div className="flex justify-center gap-2">
                <Button onClick={onAgain}>
                  <RotateCcw /> New round
                </Button>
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

export function PatternFlash() {
  const [round, setRound] = useState(0);
  return <Deck key={round} onAgain={() => setRound((r) => r + 1)} />;
}
