"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import GlassRobotLoader from "@/components/ui/glass-robot-loader";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------
   Loader variants (spec §6). Pick by expected wait:
   <300ms: nothing · 300ms-2s: Skeleton / InlineLoader · >2s: tips, animations, progress
   ------------------------------------------------------------------ */

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("skeleton h-4 w-full", className)} />;
}

export function InlineLoader({ label = "loading" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 figures text-xs text-muted-foreground" role="status">
      <span className="flex gap-1">
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="size-1.5 rounded-full bg-primary"
            animate={{ opacity: [0.25, 1, 0.25] }}
            transition={{ duration: 1, repeat: Infinity, delay: i * 0.15 }}
          />
        ))}
      </span>
      {label}
    </span>
  );
}

const BOOT_LINES = ["Opening your workspace", "Fetching your problems", "Loading your revision queue"];

/** First app load: the glass robot forms while its rim fills step by step, then the shell fades in. */
export function BootScreen({ done = false, onFinished }: { done?: boolean; onFinished?: () => void }) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (step < BOOT_LINES.length) {
      const t = setTimeout(() => setStep((s) => s + 1), 420);
      return () => clearTimeout(t);
    }
    if (done) {
      const t = setTimeout(() => onFinished?.(), 650);
      return () => clearTimeout(t);
    }
  }, [step, done, onFinished]);

  const finished = step >= BOOT_LINES.length && done;
  const progress = finished ? 100 : Math.round((step / BOOT_LINES.length) * 90);
  const line = finished ? "Ready. Let's grind." : BOOT_LINES[Math.min(step, BOOT_LINES.length - 1)];

  return (
    <motion.div
      className="fixed inset-0 z-50 grid place-items-center bg-background/70 px-6 backdrop-blur-xl"
      role="status"
      aria-live="polite"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.45 } }}
    >
      <div className="flex flex-col items-center gap-5 text-foreground">
        <GlassRobotLoader progress={progress} label="Loading Grindset" showLabel={false} />
        <AnimatePresence mode="wait">
          <motion.p
            key={line}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25 }}
            className="figures text-sm text-muted-foreground"
          >
            {line}
          </motion.p>
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

const TIPS = [
  "Sorted array and you need a pair? Think two pointers.",
  "Subarray sum equals k? Prefix sums with a hash map.",
  "\"Smallest value that works\" usually means binary search on the answer.",
  "Next greater element? Use a monotonic stack.",
  "Overlapping subproblems? Recursion first, then memoise, then tabulate.",
  "Shortest path in an unweighted grid? Breadth-first search.",
  "n ≤ 20? Bitmask or backtracking is usually fine.",
  "n ≤ 10^5? Aim for O(n log n).",
];

/** Rotating DSA tips for waits over ~2 s. */
export function TipCard({ className }: { className?: string }) {
  const [i, setI] = useState(() => Math.floor(Math.random() * TIPS.length));
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % TIPS.length), 4000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className={cn("glass rounded-2xl px-5 py-4", className)} role="status">
      <p className="mb-1 text-xs font-medium text-muted-foreground">{"Tip"}</p>
      <AnimatePresence mode="wait">
        <motion.p
          key={i}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.35 }}
          className="text-sm"
        >
          {TIPS[i]}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}
