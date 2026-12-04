"use client";

import { ArrowRight, Brain, CalendarClock, CalendarDays, Clock, Flame, History, Link2, Shuffle, Target, TrainTrack, Trophy } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { DayTasks, usePlan } from "@/components/company/plan";
import { DailyQuests } from "@/components/dashboard/quests";
import { useRecent } from "@/components/layout/shortcuts";
import { Avatar, displayName, useFriends } from "@/components/social/people";
import { DifficultyBadge } from "@/components/problems/badges";
import { AnimatedNumber, ProgressBar, ProgressRing } from "@/components/problems/progress-ring";
import { ConnectedAccounts } from "@/components/tracking/connected-accounts";
import { Heatmap } from "@/components/tracking/heatmap";
import { useProblemDrawer } from "@/components/tracking/problem-drawer";
import { Button } from "@/components/ui/button";
import { LiquidMetalButton } from "@/components/ui/liquid-metal-button";
import { SpotlightCard } from "@/components/ui/glass-card";
import { Skeleton } from "@/components/ui/loaders";
import { lineOf, lineVar, MetroLine, RevisionRoute } from "@/components/ui/metro";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { CONFIDENCE, formatDuration } from "@/lib/tracking";
import type { HeatDay, PlatformAccount, Problem, Summary, TopicNode } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "Late night grind";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

const container = { hidden: {}, show: { transition: { staggerChildren: 0.05 } } };
const item = { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] as const } } };

function Widget({ title, icon: Icon, className, children, action }: { title: string; icon: React.ElementType; className?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <motion.div variants={item} className={className}>
      <SpotlightCard className="h-full p-5" tilt={false}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Icon className="size-4" /> {title}
          </h2>
          {action}
        </div>
        {children}
      </SpotlightCard>
    </motion.div>
  );
}

/** Flame that grows (and flickers) with the streak. */
function StreakFlame({ streak }: { streak: number }) {
  const scale = Math.min(1.35, 0.85 + streak * 0.03);
  return (
    <motion.div
      className="relative grid size-16 place-items-center"
      animate={streak > 0 ? { scale: [scale, scale * 1.06, scale], rotate: [0, -2, 2, 0] } : { scale: 0.85 }}
      transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
    >
      <Flame className={cn("relative size-12", streak > 0 ? "fill-number/40 text-number" : "text-muted-foreground/40")} strokeWidth={1.5} />
    </motion.div>
  );
}

/** Each topic as a metro line: how far along it you have travelled. */
function YourLines({ topics }: { topics: TopicNode[] | undefined }) {
  const rows = (topics ?? [])
    .filter((t) => t.total > 0)
    .sort((a, b) => (b.solved > 0 ? 1 : 0) - (a.solved > 0 ? 1 : 0) || b.solved / b.total - a.solved / a.total)
    .slice(0, 7);
  const started = rows.some((t) => t.solved > 0);
  return (
    <motion.div variants={item} className="md:col-span-2 xl:col-span-3">
      <SpotlightCard className="h-full p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <TrainTrack className="size-5 text-muted-foreground" /> Your lines
          </h2>
          <Link href="/topics" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            All topics <ArrowRight className="size-3.5" />
          </Link>
        </div>
        {!topics ? (
          <div className="space-y-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-6 w-full" />
            ))}
          </div>
        ) : (
          <ul className="space-y-3.5">
            {rows.map((t) => {
              const line = lineOf(t.slug);
              return (
                <li key={t.slug}>
                  <Link href={`/topics/${t.slug}`} className="group grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 rounded-lg px-1 py-0.5 sm:grid-cols-[minmax(7rem,14rem)_1fr_4.5rem] sm:gap-6">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="h-3 w-3 shrink-0 rounded-[4px]" style={{ background: lineVar(line) }} />
                      <span className="truncate font-semibold group-hover:underline">{t.name}</span>
                    </span>
                    <MetroLine line={line} solved={t.solved} total={t.total} stations={9} className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto" />
                    <span className="figures text-right text-sm text-muted-foreground">
                      <span className="font-semibold text-foreground">{t.solved}</span>/{t.total}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {topics && !started && <p className="mt-5 text-sm text-muted-foreground">Pick any line and solve its first problem: your station appears here.</p>}
      </SpotlightCard>
    </motion.div>
  );
}

const DIFFS: { key: string; label: string; color: string }[] = [
  { key: "easy", label: "Easy", color: "var(--syntax-string)" },
  { key: "medium", label: "Medium", color: "var(--syntax-number)" },
  { key: "hard", label: "Hard", color: "var(--destructive)" },
];

export default function DashboardPage() {
  const { user } = useAuth();
  const { data: s } = useApi<Summary>("/tracking/summary");
  const { data: heat } = useApi<HeatDay[]>("/tracking/heatmap");
  const { data: accounts } = useApi<PlatformAccount[]>("/sync/accounts");
  const { open } = useProblemDrawer();
  const { data: plan } = usePlan();
  const { data: friends } = useFriends();
  const { data: topics } = useApi<TopicNode[]>("/topics");
  const recent = useRecent(user?.id);
  if (!user) return null;
  const planToday = plan?.days.find((d) => d.date === plan.today);
  const show = (id: "quests" | "goal" | "streak" | "due" | "activity" | "solved" | "recent" | "accounts") => !user.settings.hidden_widgets?.includes(id);
  const online = (friends?.friends ?? []).filter((f) => f.online);

  const name = user.display_name || user.username;
  const goal = s?.daily_goal ?? user.settings.daily_goal;
  const today = s?.today.solved ?? 0;
  const goalDone = today >= goal;
  const solvedTotal = s?.counts.solved ?? 0;
  const noAccounts = accounts !== undefined && accounts.length === 0;

  const openProblem = async (id: string) => {
    try {
      open(await api<Problem>(`/problems/${id}`));
    } catch {
      /* deleted or hidden */
    }
  };

  return (
    <div className="space-y-6 pt-2">
      <section className="flex flex-wrap items-end justify-between gap-5">
        <div className="min-w-0">
          <h1 className="font-display text-4xl font-extrabold sm:text-5xl">
            {greeting()}, {name}.
          </h1>
          <p className="mt-2 max-w-2xl text-base text-muted-foreground">
            {new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}.{" "}
            {s ? (
              <>
                You&apos;re on a <span className="figures font-semibold text-foreground">{s.streak.current}</span>-day streak and have solved{" "}
                <span className="figures font-semibold text-foreground">{today}</span> of <span className="figures">{goal}</span> today.
              </>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <LiquidMetalButton asChild size="lg">
            <Link href="/revise?mode=revise2">
              <Shuffle /> Revise 2
            </Link>
          </LiquidMetalButton>
          <Button asChild size="lg" variant="glass">
            <Link href="/problems">Find a problem</Link>
          </Button>
        </div>
      </section>

      {/* where you were, and who's around */}
      {(recent.length > 0 || online.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          {recent.length > 0 && (
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">Continue</span>
              {recent.slice(0, 3).map((r) => (
                <Link key={r.id} href={`/editor?problem=${r.id}`} className="glass max-w-56 truncate rounded-lg px-3 py-1 text-sm hover:border-foreground/30">
                  {r.title}
                </Link>
              ))}
            </div>
          )}
          {online.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">Online</span>
              {online.slice(0, 5).map((f) => (
                <Link key={f.user.id} href={`/leagues?tab=friends&chat=${f.user.id}`} className="glass flex items-center gap-2 rounded-lg py-0.5 pl-0.5 pr-3 text-sm" title={f.activity ?? "online"}>
                  <Avatar user={f.user} size={22} />
                  {displayName(f.user)}
                  <span className="size-1.5 rounded-full bg-string" />
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {show("quests") && s && <DailyQuests summary={s} />}

      <motion.div variants={container} initial="hidden" animate="show" className="grid grid-flow-row-dense grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <YourLines topics={topics} />

        {noAccounts && (
          <Widget title="Auto-track your solves" icon={Link2} className="md:col-span-2 xl:col-span-4">
            <p className="mb-4 text-sm text-muted-foreground">
              Connect your accounts and every problem you solve on LeetCode or Codeforces gets ticked off here automatically.
            </p>
            <ConnectedAccounts />
          </Widget>
        )}

        {show("goal") && (
          <Widget title="Daily goal" icon={Target}>
            <div className="flex items-center gap-5">
              <ProgressRing value={today} total={goal} size={96} stroke={8} color={goalDone ? "var(--syntax-string)" : "var(--primary)"}>
                <div className="figures text-center">
                  <AnimatedNumber value={today} className="font-display text-3xl font-extrabold" />
                  <span className="text-xs text-muted-foreground">/{goal}</span>
                </div>
              </ProgressRing>
              <div className="text-sm">
                <p className="font-semibold">{goalDone ? "Goal done for today." : `${goal - today} more to go`}</p>
                <p className="mt-1 figures text-xs text-muted-foreground">{s ? `${s.today.minutes} min today` : " "}</p>
              </div>
            </div>
          </Widget>
        )}

        {show("streak") && (
          <Widget title="Streak" icon={Flame}>
            <div className="flex items-center gap-4">
              <StreakFlame streak={s?.streak.current ?? 0} />
              <div>
                <p className="figures font-display text-5xl font-extrabold">
                  <AnimatedNumber value={s?.streak.current ?? 0} />
                  <span className="ml-1 text-base text-muted-foreground">days</span>
                </p>
                <p className="mt-1 figures text-xs text-muted-foreground">Longest streak: {s?.streak.longest ?? 0} days</p>
              </div>
            </div>
          </Widget>
        )}

        {show("due") && (
          <Widget title="Due for revision" icon={Brain}>
            <p className="figures font-display text-5xl font-extrabold">
              <AnimatedNumber value={s?.due_for_revision ?? 0} />
            </p>
            <RevisionRoute stage={6} className="mt-4" />
            <div className="mt-4 flex flex-wrap gap-2">
              <Button asChild size="sm">
                <Link href="/revise?mode=revise2">
                  <Shuffle /> Revise 2
                </Link>
              </Button>
              {(s?.due_for_revision ?? 0) > 0 && (
                <Button asChild size="sm" variant="glass">
                  <Link href="/revise?mode=spaced">Clear due</Link>
                </Button>
              )}
            </div>
          </Widget>
        )}

        {plan && planToday && (
          <Widget
            title={`${plan.company_name ?? "Interview"} in ${plan.days_left} ${plan.days_left === 1 ? "day" : "days"}: today's plan`}
            icon={CalendarClock}
            className="md:col-span-2 xl:col-span-4"
            action={
              <Link href="/companies?view=plan" className="figures text-xs text-muted-foreground hover:text-foreground">
                Full plan
              </Link>
            }
          >
            <DayTasks day={planToday} />
          </Widget>
        )}

        {show("recent") && (
          <Widget
            title="Recent solves"
            icon={History}
            className="md:col-span-2"
            action={
              <Link href="/problems?status=solved&sort=newest" className="figures text-xs text-muted-foreground hover:text-foreground">
                All
              </Link>
            }
          >
            {s && s.recent.length === 0 ? (
              <div className="py-6 text-center text-sm text-muted-foreground">
                Nothing solved yet. <Link href="/topics" className="text-primary underline">Pick a topic</Link> to start your first line.
              </div>
            ) : (
              <ul className="space-y-1">
                {(s?.recent ?? []).map((r, i) => (
                  <motion.li key={r.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }}>
                    <button onClick={() => openProblem(r.id)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-foreground/[0.05]">
                      <span className="size-2.5 shrink-0 rounded-full border-[2.5px] border-line-green" />
                      <span className="flex-1 truncate text-sm">{r.title}</span>
                      {r.confidence && <span className="hidden figures text-xs text-muted-foreground sm:inline">{CONFIDENCE.find((c) => c.value === r.confidence)?.label}</span>}
                      <DifficultyBadge difficulty={r.difficulty} />
                      <span className="w-16 text-right figures text-xs text-muted-foreground">
                        {r.solved_at ? new Date(r.solved_at).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : ""}
                      </span>
                    </button>
                  </motion.li>
                ))}
                {!s && Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-9 w-full" />)}
              </ul>
            )}
          </Widget>
        )}

        {show("activity") && (
          <Widget title="Activity" icon={CalendarDays} className="md:col-span-2 xl:col-span-3">
            {heat ? <Heatmap days={heat} todayIso={s?.today.day} /> : <Skeleton className="h-32 w-full rounded-xl" />}
          </Widget>
        )}

        {show("solved") && (
          <Widget title="Solved" icon={Trophy}>
            <div className="space-y-3">
              {DIFFS.map((d) => {
                const n = s?.solved_by_difficulty[d.key] ?? 0;
                return (
                  <div key={d.key}>
                    <div className="mb-1 flex justify-between figures text-xs">
                      <span style={{ color: d.color }}>{d.label}</span>
                      <span className="text-muted-foreground">{n}</span>
                    </div>
                    <ProgressBar value={n} total={Math.max(1, solvedTotal)} color={d.color} />
                  </div>
                );
              })}
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 figures text-xs">
              {[
                ["attempted", "text-number"],
                ["stuck", "text-destructive"],
                ["revise_later", "text-keyword"],
              ].map(([k, c]) => (
                <div key={k} className="rounded-xl bg-foreground/[0.04] px-2 py-2 text-center">
                  <p className={cn("text-lg font-semibold", c)}>{s?.counts[k] ?? 0}</p>
                  <p className="text-[10px] text-muted-foreground">{k === "revise_later" ? "revise" : k}</p>
                </div>
              ))}
            </div>
            <p className="mt-3 flex items-center gap-1.5 figures text-xs text-muted-foreground">
              <Clock className="size-3.5" /> {formatDuration((s?.total_minutes ?? 0) * 60)} tracked
            </p>
          </Widget>
        )}

        {!noAccounts && accounts && show("accounts") && (
          <Widget title="Connected accounts" icon={Link2} className="md:col-span-2 xl:col-span-4">
            <ConnectedAccounts />
          </Widget>
        )}
      </motion.div>
    </div>
  );
}
