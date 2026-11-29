"use client";

import { ArrowUpRight, Search, Sparkles } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AddProblemButton } from "@/components/problems/add-problem";
import { AnimatedNumber, ProgressBar, ProgressRing } from "@/components/problems/progress-ring";
import { SpotlightCard } from "@/components/ui/glass-card";
import { Skeleton } from "@/components/ui/loaders";
import { useAuth } from "@/lib/auth";
import { useLoadingPhase } from "@/lib/hooks";
import { fmt, topicAccent, TopicIcon } from "@/lib/problem-meta";
import type { SeedList, TopicNode } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const container = { hidden: {}, show: { transition: { staggerChildren: 0.04 } } };
const item = { hidden: { opacity: 0, y: 14, scale: 0.98 }, show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] as const } } };

function TopicCard({ topic, index }: { topic: TopicNode; index: number }) {
  const accent = topicAccent(index);
  const pct = topic.total ? Math.round((topic.solved / topic.total) * 100) : 0;

  return (
    <motion.div variants={item} layout exit={{ opacity: 0, scale: 0.96 }}>
      <Link href={`/topics/${topic.slug}`} className="block h-full">
        <SpotlightCard className="group h-full p-5">
          <div className="flex items-start gap-4">
            <div className="grid size-11 shrink-0 place-items-center rounded-2xl" style={{ background: `color-mix(in oklab, ${accent} 16%, transparent)`, color: accent }}>
              <TopicIcon name={topic.icon} className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="flex items-center gap-1 font-semibold tracking-tight">
                {topic.name}
                <ArrowUpRight className="size-4 -translate-x-1 opacity-0 transition-all duration-300 group-hover:translate-x-0 group-hover:opacity-60" />
              </h3>
              <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{topic.description}</p>
            </div>
            <ProgressRing value={topic.solved} total={topic.total} size={48} stroke={4} color={accent}>
              <span className="font-mono text-[10px] font-semibold">{pct}%</span>
            </ProgressRing>
          </div>

          {topic.children.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {topic.children.slice(0, 5).map((c) => (
                <span key={c.slug} className="rounded-full bg-foreground/[0.05] px-2 py-0.5 text-[11px] text-muted-foreground">
                  {c.name}
                </span>
              ))}
              {topic.children.length > 5 && <span className="px-1 text-[11px] text-muted-foreground">+{topic.children.length - 5}</span>}
            </div>
          )}

          <div className="mt-4 flex items-center justify-between font-mono text-xs text-muted-foreground">
            <span>
              <span className="text-foreground">{fmt.format(topic.solved)}</span> / {fmt.format(topic.total)} solved
            </span>
          </div>
        </SpotlightCard>
      </Link>
    </motion.div>
  );
}

const PROBLEM_SETS = new Set(["leetcode-problemset", "cses"]);

function ListCard({ list, index }: { list: SeedList; index: number }) {
  const accent = topicAccent(index + 1);
  const isSet = PROBLEM_SETS.has(list.slug);
  return (
    <motion.div variants={item}>
      <Link href={`/problems?list=${list.slug}&sort=ladder`} className="block">
        <SpotlightCard className="group p-5" tilt={false}>
          <div className="flex items-center gap-2 text-xs font-medium" style={{ color: accent }}>
            <Sparkles className="size-3.5" /> {isSet ? "problem set" : "interview list"}
          </div>
          <div className="mt-2 flex items-end justify-between gap-3">
            <h3 className="text-lg font-semibold tracking-tight">{list.name}</h3>
            <span className="shrink-0 font-mono text-xs text-muted-foreground">
              {fmt.format(list.solved)}/{fmt.format(list.problem_count)}
            </span>
          </div>
          <ProgressBar value={list.solved} total={list.problem_count} color={accent} className="mt-3" />
        </SpotlightCard>
      </Link>
    </motion.div>
  );
}

export default function TopicsPage() {
  const { user } = useAuth();
  const { data: topics, isLoading } = useApi<TopicNode[]>("/topics");
  const { data: lists } = useApi<SeedList[]>("/lists");
  const [q, setQ] = useState("");
  const phase = useLoadingPhase(isLoading && !topics);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!topics) return [];
    if (!s) return topics;
    return topics.filter((t) => t.name.toLowerCase().includes(s) || t.children.some((c) => c.name.toLowerCase().includes(s)) || t.description?.toLowerCase().includes(s));
  }, [topics, q]);

  if (!user) return null;

  return (
    <div className="space-y-5 pt-2">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-xs text-comment">{"// question bank"}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
            Pick a topic. <span className="text-gradient">Climb the ladder.</span>
          </h1>
          <p className="mt-2 font-mono text-sm text-muted-foreground">
            <span className="text-function">topics</span>: <AnimatedNumber value={topics?.length ?? 0} /> ·{" "}
            <span className="text-function">platforms</span>: LeetCode, Codeforces, CSES + your own links
          </p>
        </div>
        <AddProblemButton />
      </section>

      {lists && lists.length > 0 && (
        <motion.section variants={container} initial="hidden" animate="show" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
          {lists.map((l, i) => (
            <ListCard key={l.slug} list={l} index={i} />
          ))}
        </motion.section>
      )}

      <section className="space-y-4">
        <label className="glass flex h-11 max-w-md items-center gap-2 rounded-full px-4 focus-within:ring-4 focus-within:ring-primary/15">
          <Search className="size-4 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a topic or pattern (knapsack, dijkstra...)" className="h-full w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground/60" />
        </label>

        {!topics ? (
          phase === "none" ? (
            <div className="h-96" />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
              {Array.from({ length: 9 }).map((_, i) => (
                <div key={i} className="glass space-y-3 rounded-3xl p-5">
                  <div className="flex gap-4">
                    <Skeleton className="size-11 rounded-2xl" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-1/2" />
                      <Skeleton className="h-3 w-4/5" />
                    </div>
                  </div>
                  <Skeleton className="h-3 w-1/3" />
                </div>
              ))}
            </div>
          )
        ) : (
          <motion.div variants={container} initial="hidden" animate="show" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            <AnimatePresence mode="popLayout">
              {shown.map((t) => (
                <TopicCard key={t.slug} topic={t} index={topics.indexOf(t)} />
              ))}
            </AnimatePresence>
          </motion.div>
        )}
        {topics && shown.length === 0 && (
          <p className="py-10 text-center font-mono text-sm text-muted-foreground">
            <span className="text-function">&gt;</span> no topic matches &quot;{q}&quot;
          </p>
        )}
      </section>
    </div>
  );
}
