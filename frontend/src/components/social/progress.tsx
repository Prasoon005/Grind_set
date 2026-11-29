"use client";

/** XP, level, streak freezes, topic boss battles and badges. */
import { Code2, Flame, Lock, Snowflake, Swords, Trophy } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { AnimatedNumber, ProgressBar, ProgressRing } from "@/components/problems/progress-ring";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { Skeleton } from "@/components/ui/loaders";
import { TopicIcon } from "@/lib/problem-meta";
import type { Badge } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useGameProfile } from "./watcher";

const REASONS: Record<string, string> = {
  solve: "Solved",
  hard_bonus: "Hard bonus",
  no_hint_bonus: "No-hint bonus",
  revise: "Revised",
  streak: "Streak day",
  streak_week: "7-day streak",
  boss: "Boss defeated",
  duel: "Duel won",
};

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

function Boss({ badge, index }: { badge: Badge; index: number }) {
  const won = !!badge.earned_at;
  return (
    <motion.li initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 12) * 0.03 }} className={cn("rounded-2xl border p-4", won ? "border-number/50 bg-number/10" : "border-[var(--glass-border)] bg-foreground/[0.03]")}>
      <div className="flex items-center gap-2">
        <TopicIcon name={badge.icon} className={cn("size-5", won ? "text-number" : "text-muted-foreground")} />
        <h3 className="mr-auto truncate text-sm font-semibold">{badge.name}</h3>
        {won ? <Trophy className="size-4 text-number" aria-label="Unlocked" /> : <Lock className="size-3.5 text-muted-foreground" aria-label="Locked" />}
      </div>
      <p className="mt-2 truncate font-mono text-[11px] text-muted-foreground" title={badge.boss_title ?? ""}>
        boss: {badge.boss_title}
      </p>
      <div className="mt-2">
        {won ? (
          <p className="text-xs text-number">Unlocked {day(badge.earned_at!)}</p>
        ) : (
          <Button asChild size="sm" variant="glass">
            <Link href={`/editor?problem=${badge.boss_problem_id}`}>
              <Swords /> Fight
            </Link>
          </Button>
        )}
      </div>
    </motion.li>
  );
}

export function ProgressTab() {
  const { data: p } = useGameProfile();
  if (!p) return <Skeleton className="h-80 rounded-3xl" />;
  const inLevel = p.xp - p.level_floor;
  const span = p.next_level_at - p.level_floor;
  const bosses = p.badges.filter((b) => b.kind === "topic");
  const others = p.badges.filter((b) => b.kind !== "topic");

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <GlassCard className="flex flex-col items-center gap-6 p-6 sm:flex-row">
          <ProgressRing value={inLevel} total={span} size={128} stroke={9} color="var(--syntax-number)">
            <div className="text-center font-mono">
              <p className="text-[10px] text-muted-foreground">LEVEL</p>
              <p className="text-3xl font-semibold">{p.level}</p>
            </div>
          </ProgressRing>
          <div className="w-full flex-1">
            <p className="font-mono text-4xl font-semibold">
              <AnimatedNumber value={p.xp} /> <span className="text-base text-muted-foreground">XP</span>
            </p>
            <p className="mt-1 font-mono text-xs text-muted-foreground">
              {p.next_level_at - p.xp} XP to level {p.level + 1} · {p.week_xp} this week
            </p>
            <ProgressBar value={inLevel} total={span} color="var(--syntax-number)" className="mt-3" />
            <p className="mt-3 text-xs text-muted-foreground">Easy 10 · Medium 20 · Hard 40 · +25% without hints · revision 5 · streak days 5 · boss 100 · duel win 30</p>
          </div>
        </GlassCard>
        <GlassCard className="space-y-3 p-6">
          <p className="flex items-center gap-2 font-mono text-2xl font-semibold">
            <Flame className="size-6 text-number" /> {p.streak} <span className="text-sm text-muted-foreground">day streak</span>
          </p>
          <div className="flex items-center gap-2">
            {Array.from({ length: p.max_freezes }).map((_, i) => (
              <span key={i} className={cn("grid size-10 place-items-center rounded-xl border", i < p.freezes ? "border-function/50 bg-function/15 text-function" : "border-dashed border-foreground/20 text-muted-foreground/40")}>
                <Snowflake className="size-5" />
              </span>
            ))}
            <span className="font-mono text-xs text-muted-foreground">
              {p.freezes}/{p.max_freezes} freezes
            </span>
          </div>
          <p className="text-xs text-muted-foreground">You earn a freeze for every 7-day streak. A missed day uses one automatically.</p>
        </GlassCard>
      </div>

      <GlassCard className="p-5">
        <h2 className="mb-1 font-semibold tracking-tight">Boss battles</h2>
        <p className="mb-4 text-sm text-muted-foreground">One hard problem per topic. Solve it without looking at the solution to unlock the badge.</p>
        {bosses.length === 0 ? (
          <p className="font-mono text-xs text-muted-foreground">{"> import the question bank to see bosses."}</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
            {bosses.map((b, i) => (
              <Boss key={b.slug} badge={b} index={i} />
            ))}
          </ul>
        )}
      </GlassCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <GlassCard className="p-5">
          <h2 className="mb-3 font-semibold tracking-tight">Milestones</h2>
          <ul className="flex flex-wrap gap-2">
            {others.map((b) => (
              <li key={b.slug} title={b.description} className={cn("flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs", b.earned_at ? "border-number/50 bg-number/15" : "border-[var(--glass-border)] text-muted-foreground opacity-60")}>
                {b.kind === "streak" ? <Flame className="size-3.5" /> : <Trophy className="size-3.5" />}
                {b.name}
              </li>
            ))}
          </ul>
        </GlassCard>
        <GlassCard className="p-5">
          <h2 className="mb-3 font-semibold tracking-tight">Recent XP</h2>
          {p.recent.length === 0 ? (
            <p className="font-mono text-xs text-muted-foreground">
              {"> nothing yet. "}
              <Link href="/topics" className="inline-flex items-center gap-1 text-primary hover:underline">
                <Code2 className="size-3" /> solve something
              </Link>
            </p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {p.recent.map((e, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="w-12 font-mono text-number">+{e.amount}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {REASONS[e.reason] ?? e.reason}
                    {e.title ? <span className="text-muted-foreground"> · {e.title}</span> : null}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">{day(e.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
