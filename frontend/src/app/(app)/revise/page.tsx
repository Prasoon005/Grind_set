"use client";

import { Brain, Bug, CalendarCheck, Layers, PencilLine, Shuffle, Zap } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { AnimatedNumber } from "@/components/problems/progress-ring";
import { CodeDrill } from "@/components/revision/code-drills";
import { PatternFlash } from "@/components/revision/pattern-flash";
import { RecallSession } from "@/components/revision/recall";
import { RESULTS } from "@/components/revision/shared";
import { GlassCard, SpotlightCard } from "@/components/ui/glass-card";
import { Skeleton } from "@/components/ui/loaders";
import { MagneticButton } from "@/components/ui/magnetic-button";
import { PopoverSelect } from "@/components/ui/popover-select";
import { useAuth } from "@/lib/auth";
import type { RevisionOverview, TopicNode } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

const container = { hidden: {}, show: { transition: { staggerChildren: 0.05 } } };
const item = { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] as const } } };

/** Two cards fanned off a deck; they spread on hover. */
function CardFan() {
  return (
    <div className="group relative hidden h-32 w-48 shrink-0 sm:block" aria-hidden>
      {[-1, 0, 1].map((i) => (
        <motion.div
          key={i}
          className={cn("glass absolute left-1/2 top-2 h-28 w-20 -translate-x-1/2 rounded-2xl p-2.5", i === 0 && "opacity-50")}
          initial={{ rotate: 0, x: 0 }}
          animate={{ rotate: i * 11, x: i * 34 }}
          whileHover={{ y: -6 }}
          transition={{ type: "spring", stiffness: 200, damping: 18, delay: 0.15 }}
        >
          <span className="block h-1.5 w-8 rounded-full bg-keyword/60" />
          <span className="mt-2 block h-1.5 w-12 rounded-full bg-foreground/15" />
          <span className="mt-1.5 block h-1.5 w-10 rounded-full bg-foreground/15" />
          <span className="mt-6 block text-center font-mono text-lg text-function">?</span>
        </motion.div>
      ))}
    </div>
  );
}

function Tile({ href, icon: Icon, title, text, color, badge }: { href: string; icon: React.ElementType; title: string; text: string; color: string; badge?: React.ReactNode }) {
  return (
    <motion.div variants={item}>
      <Link href={href} className="block h-full rounded-3xl">
        <SpotlightCard className="h-full p-5">
          <div className="flex items-start justify-between">
            <Icon className="size-6" style={{ color }} />
            {badge}
          </div>
          <h3 className="mt-3 font-semibold tracking-tight">{title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{text}</p>
        </SpotlightCard>
      </Link>
    </motion.div>
  );
}

function Stat({ label, value, suffix }: { label: string; value: number | null | undefined; suffix?: string }) {
  return (
    <span>
      <span className="text-function">{label}</span>:{" "}
      {value == null ? "—" : <AnimatedNumber value={value} />}
      {value != null && suffix}
    </span>
  );
}

function Hub() {
  const router = useRouter();
  const { data: o } = useApi<RevisionOverview>("/revision/overview");
  const { data: topics } = useApi<TopicNode[]>("/topics");
  const [topic, setTopic] = useState<string | null>(null);
  const options = useMemo(
    () =>
      (topics ?? []).flatMap((t) =>
        [t, ...t.children]
          .filter((x) => x.solved > 0)
          .map((x) => ({ value: x.slug, label: x.slug === t.slug ? t.name : `${t.name} › ${x.name}`, hint: `${x.solved}` })),
      ),
    [topics],
  );
  const maxUpcoming = Math.max(1, ...(o?.upcoming ?? []).map((u) => u.count));

  return (
    <div className="space-y-6 pt-2">
      <section>
        <p className="font-mono text-xs text-comment">{"// solved once is not learnt"}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
          Revise smarter. <span className="text-gradient">Not harder.</span>
        </h1>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-sm text-muted-foreground">
          <Stat label="due" value={o?.due} />
          <Stat label="revised today" value={o?.revised_today} />
          <Stat label="mastered" value={o?.mastered} />
          <Stat label="retention 30d" value={o?.retention_30d} suffix="%" />
        </p>
      </section>

      <GlassCard className="flex items-center gap-6 p-6 sm:p-8">
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl font-semibold tracking-tight">Revise 2</h2>
          <p className="mt-1.5 max-w-md text-sm text-muted-foreground">
            Two problems from your solved list, leaning toward old solves, shaky confidence, hints used and weak topics.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <MagneticButton size="lg" onClick={() => router.push("/revise?mode=revise2")} disabled={o?.pool === 0}>
              <Shuffle /> Deal 2 problems
            </MagneticButton>
            {o && (
              <span className="font-mono text-xs text-muted-foreground">
                {o.pool === 0 ? (
                  <>
                    solve something first. <Link href="/topics" className="text-primary hover:underline">pick a topic</Link>
                  </>
                ) : (
                  `from ${o.pool} solved`
                )}
              </span>
            )}
          </div>
        </div>
        <CardFan />
      </GlassCard>

      <motion.div variants={container} initial="hidden" animate="show" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile
          href="/revise?mode=spaced"
          icon={CalendarCheck}
          color="var(--syntax-string)"
          title="Due today"
          text="Spaced repetition: back after 1, 3, 7 and 21 days."
          badge={o && o.due > 0 ? <span className="rounded-full bg-string/15 px-2 py-0.5 font-mono text-xs text-string">{o.due}</span> : null}
        />
        <Tile href="/revise?mode=fill_blanks" icon={PencilLine} color="var(--syntax-function)" title="Fill in the blanks" text="Your own code with the key lines hidden." />
        <Tile href="/revise?mode=bug_hunt" icon={Bug} color="var(--destructive)" title="Bug Hunt" text="Find the bugs planted in your solution." />
        <Tile href="/revise?mode=pattern_flash" icon={Zap} color="var(--syntax-number)" title="Pattern Flash" text="Pick the pattern in 30 seconds." />
      </motion.div>

      <div className="grid gap-4 lg:grid-cols-3">
        <GlassCard className="relative z-10 p-5">
          <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Layers className="size-4" /> Topic revision
          </h2>
          <p className="mb-4 mt-2 text-sm text-muted-foreground">Interview tomorrow? Five solved problems from one topic.</p>
          <PopoverSelect value={topic} onChange={setTopic} options={options} placeholder={options.length || !topics ? "Pick a topic" : "Solve something first"} searchable />
          <MagneticButton className="mt-3 w-full" variant="glass" disabled={!topic} onClick={() => router.push(`/revise?mode=topic&topic=${topic}`)}>
            Start 5
          </MagneticButton>
        </GlassCard>

        <GlassCard className="p-5">
          <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <CalendarCheck className="size-4" /> Coming up
          </h2>
          {o ? (
            <div className="mt-4 flex h-32 items-end gap-2">
              {o.upcoming.map((u) => (
                <div key={u.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${u.count} due`}>
                  <span className="font-mono text-[10px] text-muted-foreground">{u.count || ""}</span>
                  <motion.span
                    className="w-full rounded-md bg-primary/60"
                    initial={{ height: 2 }}
                    animate={{ height: u.count ? `${Math.max(8, (u.count / maxUpcoming) * 70)}%` : 2 }}
                  />
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {new Date(`${u.day}T00:00:00`).toLocaleDateString(undefined, { weekday: "narrow" })}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <Skeleton className="mt-4 h-32 rounded-xl" />
          )}
        </GlassCard>

        <GlassCard className="p-5">
          <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Brain className="size-4" /> Recent revisions
          </h2>
          {o?.recent.length === 0 && <p className="mt-4 font-mono text-xs text-muted-foreground">{"> nothing yet."}</p>}
          <ul className="mt-3 space-y-1.5">
            {o?.recent.map((r, i) => {
              const res = RESULTS.find((x) => x.id === r.result)!;
              return (
                <li key={i} className="flex items-center gap-2 text-sm">
                  <res.icon className={cn("size-3.5 shrink-0", res.className.split(" ")[1])} aria-label={res.label} />
                  <span className="min-w-0 flex-1 truncate">{r.title}</span>
                  <span className="font-mono text-[10px] text-muted-foreground">{r.mode.replace("_", " ")}</span>
                </li>
              );
            })}
          </ul>
        </GlassCard>
      </div>
    </div>
  );
}

function ReviseView() {
  const { user } = useAuth();
  const params = useSearchParams();
  const [round, setRound] = useState(0);
  if (!user) return null;

  const mode = params.get("mode");
  const topic = params.get("topic");
  const problem = params.get("problem");

  switch (mode) {
    case "revise2":
    case "spaced":
    case "topic":
    case "revise_only":
      return <RecallSession key={`${mode}-${topic}-${problem}-${round}`} mode={mode} topic={topic} problemId={problem} onAgain={() => setRound((r) => r + 1)} />;
    case "fill_blanks":
    case "bug_hunt":
      return <CodeDrill key={mode} drill={mode} problemId={problem} />;
    case "pattern_flash":
      return <PatternFlash />;
    default:
      return <Hub />;
  }
}

export default function RevisePage() {
  return (
    <Suspense>
      <ReviseView />
    </Suspense>
  );
}
