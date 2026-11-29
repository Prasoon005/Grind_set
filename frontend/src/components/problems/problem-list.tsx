"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef } from "react";
import { InlineLoader, TipCard } from "@/components/ui/loaders";
import { useLoadingPhase } from "@/lib/hooks";
import { fmt, TIERS } from "@/lib/problem-meta";
import type { Problem, ProblemPage, Tier } from "@/lib/types";
import { useApiPages } from "@/lib/use-api";
import { cn } from "@/lib/utils";
import { ProblemRow, ProblemRowSkeleton } from "./problem-row";

function groupByTier(items: Problem[]) {
  const groups: { tier: Tier; items: Problem[] }[] = [];
  for (const p of items) {
    const last = groups[groups.length - 1];
    if (last && last.tier === p.tier) last.items.push(p);
    else groups.push({ tier: p.tier, items: [p] });
  }
  return groups;
}

/** Ladder rung header with a glowing node on the rail. */
function TierHeader({ tier, count }: { tier: Tier; count?: number }) {
  const t = TIERS[tier];
  return (
    <motion.div
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      className="relative flex items-center gap-3 py-3 pl-10"
    >
      <span
        className="absolute left-[11px] top-1/2 size-3 -translate-y-1/2 rounded-full ring-4 ring-background"
        style={{ background: t.color, boxShadow: `0 0 14px ${t.color}` }}
      />
      <span className="font-mono text-sm font-semibold" style={{ color: t.color }}>
        {t.label}
      </span>
      <span className="font-mono text-xs text-comment">{`// ${t.hint}`}</span>
      {count !== undefined && <span className="ml-auto font-mono text-xs text-muted-foreground">{fmt.format(count)}</span>}
    </motion.div>
  );
}

export function ProblemList({
  path,
  ladder,
  showTopics = false,
  tierCounts,
  emptyHint,
}: {
  path: string | null;
  ladder: boolean;
  showTopics?: boolean;
  tierCounts?: Partial<Record<Tier, number>>;
  emptyHint?: React.ReactNode;
}) {
  const { items, total, isLoading, hasMore, loadingMore, loadMore, isValidating, data } = useApiPages<ProblemPage>(path);
  const firstLoad = isLoading && !data;
  const phase = useLoadingPhase(firstLoad);
  const sentinel = useRef<HTMLDivElement>(null);

  // Infinite scroll: load the next page when the sentinel comes into view.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore) return;
    const io = new IntersectionObserver((entries) => entries[0]?.isIntersecting && !loadingMore && loadMore(), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loadingMore, loadMore]);

  if (firstLoad) {
    if (phase === "none") return <div className="h-64" />;
    return (
      <div className="space-y-4">
        {phase === "long" && <TipCard />}
        <ul className="space-y-1">
          {Array.from({ length: 8 }).map((_, i) => (
            <ProblemRowSkeleton key={i} />
          ))}
        </ul>
      </div>
    );
  }

  if (!items.length)
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="glass rounded-3xl px-6 py-14 text-center font-mono text-sm">
        <p>
          <span className="text-function">&gt;</span> no problems match.
        </p>
        <p className="mt-1 text-comment">{"// "}{emptyHint ?? "try removing a filter"}</p>
      </motion.div>
    );

  const groups = ladder ? groupByTier(items) : [{ tier: null as Tier | null, items }];

  return (
    <div className="relative">
      <div className="mb-2 flex items-center justify-between px-1 font-mono text-xs text-muted-foreground">
        <span>
          <span className="text-function">{fmt.format(total)}</span> problems
        </span>
        <AnimatePresence>{isValidating && !loadingMore && <InlineLoader label="updating" />}</AnimatePresence>
      </div>

      <div className="relative">
        {ladder && (
          <motion.div
            aria-hidden
            className="absolute bottom-4 left-[16px] top-4 w-px origin-top"
            style={{ background: "linear-gradient(var(--syntax-string), var(--syntax-function), var(--syntax-keyword))", opacity: 0.35 }}
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
          />
        )}
        {groups.map((g, gi) => (
          <section key={`${g.tier}-${gi}`}>
            {g.tier && <TierHeader tier={g.tier} count={tierCounts?.[g.tier]} />}
            <ul className={cn("grid grid-cols-1 gap-x-3 gap-y-0.5 min-[1700px]:grid-cols-2", ladder && "pl-6")}>
              <AnimatePresence initial={false}>
                {g.items.map((p, i) => (
                  <ProblemRow key={p.id} problem={p} index={i} showTopics={showTopics} />
                ))}
              </AnimatePresence>
            </ul>
          </section>
        ))}
      </div>

      <div ref={sentinel} className="flex h-16 items-center justify-center">
        {loadingMore && <InlineLoader label="loading more" />}
        {!hasMore && items.length > 30 && <span className="font-mono text-xs text-comment">{"// end of list. go solve something."}</span>}
      </div>
    </div>
  );
}
