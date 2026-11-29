"use client";

import { Building2, Lock, Sparkles, Timer, User } from "lucide-react";
import { motion } from "motion/react";
import { useProblemDrawer } from "@/components/tracking/problem-drawer";
import { StatusControl } from "@/components/tracking/status-control";
import { useProblemState, useTimer } from "@/lib/tracking";
import type { Problem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DifficultyBadge, PlatformLink } from "./badges";

// Badges for hand-picked interview lists only (whole problem sets like CSES/LeetCode Problem Set would be noise).
const LIST_LABELS: Record<string, string> = {
  "neetcode-150": "NeetCode 150",
  "leetcode-75": "LeetCode 75",
  "top-interview-150": "Top Interview 150",
  "top-100-liked": "Top 100 Liked",
};

export function ProblemRow({ problem, index, showTopics = false }: { problem: Problem; index: number; showTopics?: boolean }) {
  const { open } = useProblemDrawer();
  const { status } = useProblemState(problem.id, problem);
  const { timer } = useTimer();
  const running = timer?.problem_id === problem.id;
  const subTopics = problem.topics.slice(0, 3);

  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.3, delay: Math.min(index % 30, 12) * 0.025, ease: [0.22, 1, 0.36, 1] }}
      onClick={() => open(problem)}
      className="group relative flex cursor-pointer flex-col gap-2 min-w-0 rounded-2xl border border-transparent bg-foreground/[0.02] px-3 py-2.5 transition-colors duration-200 hover:border-[var(--glass-border)] hover:bg-foreground/[0.035] sm:flex-row sm:items-center sm:gap-4"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <StatusControl problemId={problem.id} server={problem} />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "truncate font-medium transition-colors duration-300 group-hover:text-primary",
                status === "solved" && "text-muted-foreground line-through decoration-string/60",
              )}
            >
              {problem.title}
            </span>
            {running && <Timer className="size-3.5 shrink-0 animate-pulse text-function" aria-label="Timer running" />}
            {problem.paid && <Lock className="size-3.5 shrink-0 text-number" aria-label="Premium" />}
            {problem.is_custom && <User className="size-3.5 shrink-0 text-function" aria-label="Added by you" />}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            {problem.lists.filter((l) => LIST_LABELS[l]).map((l) => (
              <span key={l} className="inline-flex items-center gap-1 font-mono text-keyword">
                <Sparkles className="size-3" /> {LIST_LABELS[l]}
              </span>
            ))}
            {problem.companies.length > 0 && (
              <span className="inline-flex items-center gap-1 capitalize">
                <Building2 className="size-3" />
                {problem.companies.slice(0, 3).join(", ").replaceAll("-", " ")}
                {problem.companies.length > 3 && <span className="opacity-70">+{problem.companies.length - 3}</span>}
              </span>
            )}
            {showTopics &&
              subTopics.map((t) => (
                <span key={t.slug} className="font-mono text-comment">
                  #{t.slug}
                </span>
              ))}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 pl-9 sm:pl-0">
        <DifficultyBadge difficulty={problem.difficulty} rating={problem.rating} />
        {problem.links.map((l) => (
          <PlatformLink key={l.url} platform={l.platform} url={l.url} />
        ))}
      </div>
    </motion.li>
  );
}

export function ProblemRowSkeleton() {
  return (
    <li className="flex items-center gap-4 px-4 py-3.5" aria-hidden>
      <span className="skeleton size-2.5 rounded-full" />
      <div className="flex-1 space-y-2">
        <div className="skeleton h-4 w-2/5" />
        <div className="skeleton h-3 w-1/4" />
      </div>
      <div className="skeleton h-5 w-14" />
      <div className="skeleton h-5 w-20 rounded-full" />
    </li>
  );
}
