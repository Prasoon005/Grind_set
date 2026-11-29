"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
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
    <span className="inline-flex items-center gap-2 font-mono text-xs text-muted-foreground" role="status">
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

const BOOT_LINES = [
  "initializing workspace...",
  "fetching your problems...",
  "loading revision queue...",
];

/** First app load: terminal lines type out with green ticks. */
export function TerminalBoot({ done = false, onFinished }: { done?: boolean; onFinished?: () => void }) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (step < BOOT_LINES.length) {
      const t = setTimeout(() => setStep((s) => s + 1), 380);
      return () => clearTimeout(t);
    }
    if (done) {
      const t = setTimeout(() => onFinished?.(), 450);
      return () => clearTimeout(t);
    }
  }, [step, done, onFinished]);

  const allShown = step >= BOOT_LINES.length;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center px-6" role="status" aria-live="polite">
      <motion.div
        initial={{ opacity: 0, y: 8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0 }}
        className="glass-strong w-full max-w-md rounded-2xl p-5 font-mono text-sm"
      >
        <div className="mb-4 flex gap-1.5">
          <span className="size-3 rounded-full bg-[#ff5f57]" />
          <span className="size-3 rounded-full bg-[#febc2e]" />
          <span className="size-3 rounded-full bg-[#28c840]" />
        </div>
        <div className="space-y-1.5">
          {BOOT_LINES.slice(0, step).map((l) => (
            <motion.p key={l} initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} className="text-muted-foreground">
              <span className="text-function">&gt;</span> {l} <span className="text-string">ok</span>
            </motion.p>
          ))}
          {allShown && done && (
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <span className="text-function">&gt;</span> ready. <span className="text-keyword">let&apos;s grind.</span>
            </motion.p>
          )}
          {!(allShown && done) && (
            <p>
              <span className="text-function">&gt;</span> <span className="inline-block h-4 w-2 translate-y-0.5 animate-blink bg-foreground/80" />
            </p>
          )}
        </div>
      </motion.div>
    </div>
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
      <p className="mb-1 font-mono text-[11px] uppercase tracking-widest text-comment">{"// tip"}</p>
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
