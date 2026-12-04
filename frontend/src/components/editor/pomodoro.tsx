"use client";

import { Coffee, Pause, Play, RotateCcw, Zap } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { timerTone } from "@/lib/feedback";
import { cn } from "@/lib/utils";

const WORK = 25 * 60;
const BREAK = 5 * 60;

/** Pomodoro (25/5) for focus mode. Reports completed pomodoros via onComplete. */
export function Pomodoro({ onPomodoro }: { onPomodoro?: (count: number) => void }) {
  const { user } = useAuth();
  const [phase, setPhase] = useState<"work" | "break">("work");
  const [left, setLeft] = useState(WORK);
  const [running, setRunning] = useState(true);
  const [done, setDone] = useState(0);
  const endAt = useRef<number>(0); // set when the countdown (re)starts

  useEffect(() => {
    if (!running) return;
    endAt.current = Date.now() + left * 1000;
    const t = setInterval(() => {
      const remaining = Math.max(0, Math.round((endAt.current - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining === 0) {
        timerTone(user?.settings);
        if (phase === "work") {
          const n = done + 1;
          setDone(n);
          onPomodoro?.(n);
          toast.success(`Pomodoro ${n} done. Take a 5 minute break.`);
          setPhase("break");
          setLeft(BREAK);
          endAt.current = Date.now() + BREAK * 1000;
        } else {
          toast("Break over. Back to the grind.");
          setPhase("work");
          setLeft(WORK);
          endAt.current = Date.now() + WORK * 1000;
        }
      }
    }, 500);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, phase]);

  const total = phase === "work" ? WORK : BREAK;
  const pct = 1 - left / total;
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");

  return (
    <div className="glass-strong flex items-center gap-3 rounded-full py-1.5 pl-2 pr-3">
      <div className="relative grid size-9 place-items-center">
        <svg className="absolute inset-0 -rotate-90" viewBox="0 0 36 36">
          <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeOpacity={0.1} strokeWidth="3" />
          <motion.circle cx="18" cy="18" r="15" fill="none" stroke={phase === "work" ? "var(--primary)" : "var(--syntax-string)"} strokeWidth="3" strokeLinecap="round" animate={{ pathLength: pct }} transition={{ duration: 0.5 }} />
        </svg>
        {phase === "work" ? <Zap className="size-3.5 text-primary" /> : <Coffee className="size-3.5 text-string" />}
      </div>
      <span className={cn("figures text-sm tabular-nums", phase === "break" && "text-string")}>
        {mm}:{ss}
      </span>
      <span className="text-xs font-medium text-muted-foreground">{done} done</span>
      <button onClick={() => setRunning((r) => !r)} className="rounded-full p-1.5 hover:bg-foreground/[0.08]" aria-label={running ? "Pause pomodoro" : "Resume pomodoro"}>
        {running ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
      </button>
      <button
        onClick={() => {
          setPhase("work");
          setLeft(WORK);
          endAt.current = Date.now() + WORK * 1000;
        }}
        className="rounded-full p-1.5 hover:bg-foreground/[0.08]"
        aria-label="Reset pomodoro"
      >
        <RotateCcw className="size-3.5" />
      </button>
    </div>
  );
}
