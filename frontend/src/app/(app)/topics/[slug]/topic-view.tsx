"use client";

import { Brain, ChevronRight } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense } from "react";
import { Videos } from "@/components/analytics/videos";
import { AddProblemButton } from "@/components/problems/add-problem";
import { FilterBar } from "@/components/problems/filter-bar";
import { ProblemList } from "@/components/problems/problem-list";
import { AnimatedNumber, ProgressBar, ProgressRing } from "@/components/problems/progress-ring";
import { problemsPath, useFilters } from "@/components/problems/use-filters";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { Skeleton } from "@/components/ui/loaders";
import { useAuth } from "@/lib/auth";
import { fmt, TIERS, TopicIcon } from "@/lib/problem-meta";
import type { Tier, TopicDetail } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

function SubTabs({ items, active, onPick }: { items: { slug: string | null; name: string; total: number }[]; active: string | null; onPick: (s: string | null) => void }) {
  return (
    <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      {items.map((it) => {
        const on = it.slug === active;
        return (
          <button
            key={it.slug ?? "all"}
            onClick={() => onPick(it.slug)}
            className={cn("relative shrink-0 rounded-full px-3.5 py-1.5 text-sm transition-colors", on ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {on && <motion.span layoutId="sub-tab" className="absolute inset-0 rounded-full bg-primary shadow-[0_6px_24px_-6px_var(--primary)]" transition={{ type: "spring", stiffness: 450, damping: 36 }} />}
            <span className="relative flex items-center gap-1.5">
              {it.name}
              <span className={cn("font-mono text-[10px]", on ? "opacity-80" : "opacity-50")}>{fmt.format(it.total)}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function TopicView() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const { filters, set, clear, activeCount } = useFilters();
  const { data: topic, error } = useApi<TopicDetail>(`/topics/${slug}`);
  // A sub-pattern page shows its siblings as tabs.
  const { data: parent } = useApi<TopicDetail>(topic?.parent ? `/topics/${topic.parent.slug}` : null);
  const sub = topic?.children.length ? filters.sub : null;
  const { data: activeTopic } = useApi<TopicDetail>(sub ? `/topics/${sub}` : null);
  const shown = (sub ? activeTopic : topic) ?? topic;

  if (!user) return null;
  if (error)
    return (
      <div className="glass mt-10 rounded-3xl p-10 text-center font-mono text-sm">
        <span className="text-function">&gt;</span> topic not found. <Link href="/topics" className="text-primary hover:underline">back to topics</Link>
      </div>
    );

  const tierCounts = Object.fromEntries((shown?.tiers ?? []).map((t) => [t.tier, t.total])) as Partial<Record<Tier, number>>;
  const tabs = topic?.children.length
    ? [{ slug: null, name: "All", total: topic.total }, ...topic.children.map((c) => ({ slug: c.slug, name: c.name, total: c.total }))]
    : parent
      ? parent.children.map((c) => ({ slug: c.slug, name: c.name, total: c.total }))
      : [];

  return (
    <div className="space-y-6 pt-2">
      <nav className="flex items-center gap-1 font-mono text-xs text-muted-foreground" aria-label="Breadcrumb">
        <Link href="/topics" className="hover:text-foreground">topics</Link>
        {topic?.parent && (
          <>
            <ChevronRight className="size-3" />
            <Link href={`/topics/${topic.parent.slug}`} className="hover:text-foreground">{topic.parent.slug}</Link>
          </>
        )}
        <ChevronRight className="size-3" />
        <span className="text-foreground">{slug}</span>
      </nav>

      <GlassCard className="overflow-hidden p-6 sm:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-center">
          <ProgressRing value={shown?.solved ?? 0} total={shown?.total ?? 0} size={112} stroke={8}>
            <div className="text-center">
              <AnimatedNumber value={shown?.solved ?? 0} className="block font-mono text-2xl font-semibold" />
              <span className="font-mono text-[10px] text-muted-foreground">/ {fmt.format(shown?.total ?? 0)}</span>
            </div>
          </ProgressRing>

          <div className="min-w-0 flex-1">
            {topic ? (
              <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
                <h1 className="flex items-center gap-3 text-3xl font-semibold tracking-tight">
                  <TopicIcon name={topic.icon ?? parent?.icon} className="size-7 text-primary" />
                  {topic.name}
                </h1>
                <p className="mt-1.5 text-muted-foreground">{topic.description}</p>
              </motion.div>
            ) : (
              <div className="space-y-2">
                <Skeleton className="h-8 w-64" />
                <Skeleton className="h-4 w-96 max-w-full" />
              </div>
            )}
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              {(["easy", "classic", "hard"] as Tier[]).map((t) => {
                const s = shown?.tiers.find((x) => x.tier === t);
                return (
                  <div key={t}>
                    <div className="mb-1.5 flex items-center justify-between font-mono text-xs">
                      <span style={{ color: TIERS[t].color }}>{TIERS[t].label}</span>
                      <span className="text-muted-foreground">
                        {s?.solved ?? 0}/{fmt.format(s?.total ?? 0)}
                      </span>
                    </div>
                    <ProgressBar value={s?.solved ?? 0} total={s?.total ?? 0} color={TIERS[t].color} />
                  </div>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start md:flex-col md:self-center">
            <AddProblemButton />
            {(shown?.solved ?? 0) > 0 && (
              <Button asChild variant="glass" size="sm">
                <Link href={`/revise?mode=topic&topic=${sub ?? slug}`}>
                  <Brain /> Revise 5
                </Link>
              </Button>
            )}
          </div>
        </div>
      </GlassCard>

      {tabs.length > 0 &&
        (topic?.children.length ? (
          <SubTabs items={tabs} active={sub} onPick={(s) => set({ sub: s })} />
        ) : (
          <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
            {tabs.map((t) => (
              <Link
                key={t.slug}
                href={`/topics/${t.slug}`}
                className={cn("shrink-0 rounded-full px-3.5 py-1.5 text-sm transition-colors", t.slug === slug ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
              >
                {t.name} <span className="font-mono text-[10px] opacity-60">{fmt.format(t.total)}</span>
              </Link>
            ))}
          </div>
        ))}

      <GlassCard className="px-5 py-3">
        <Videos key={sub ?? slug} topicSlug={sub ?? slug} />
      </GlassCard>

      <FilterBar filters={filters} set={set} clear={clear} activeCount={activeCount} platformCounts={shown?.platforms} />

      <ProblemList
        key={sub ?? slug}
        path={topic ? problemsPath(filters, sub ?? slug) : null}
        ladder={filters.sort === "ladder"}
        tierCounts={activeCount === 0 ? tierCounts : undefined}
      />
    </div>
  );
}

export function TopicPageClient() {
  return (
    <Suspense>
      <TopicView />
    </Suspense>
  );
}
