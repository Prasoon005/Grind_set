"use client";

import { Check, Pause, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { formatDuration, useTimer } from "@/lib/tracking";

/** Seconds since `startedAt`, ticking every second. */
export function useElapsed(startedAt: string | null | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [startedAt]);
  return startedAt ? Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000)) : 0;
}

/** Floating glass pill shown on every page while a solve timer runs. */
export function TimerPill() {
  const { timer, stop, discard } = useTimer();
  const elapsed = useElapsed(timer?.started_at);

  return (
    <AnimatePresence>
      {timer && (
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.95 }}
          transition={{ type: "spring", stiffness: 380, damping: 30 }}
          className="glass-strong fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full py-2 pl-4 pr-2 shadow-2xl md:left-auto md:right-6 md:translate-x-0"
          role="timer"
          aria-label={`Timer running for ${timer.problem_title}`}
        >
          <span className="relative flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-string opacity-60" />
            <span className="relative inline-flex size-2.5 rounded-full bg-string" />
          </span>
          <span className="max-w-[10rem] truncate text-sm sm:max-w-[14rem]">{timer.problem_title}</span>
          <span className="font-mono text-sm tabular-nums text-function">{formatDuration(elapsed, true)}</span>
          <div className="flex items-center gap-1">
            <button onClick={() => stop("solved")} title="Stop and mark solved" className="grid size-8 place-items-center rounded-full bg-string/15 text-string transition-colors hover:bg-string/25">
              <Check className="size-4" />
            </button>
            <button onClick={() => stop()} title="Stop (keep the time)" className="grid size-8 place-items-center rounded-full hover:bg-foreground/[0.08]">
              <Pause className="size-4" />
            </button>
            <button onClick={() => discard()} title="Discard this session" className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
              <Trash2 className="size-4" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
