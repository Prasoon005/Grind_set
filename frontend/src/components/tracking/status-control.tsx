"use client";

import { Check } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { click, originOf } from "@/lib/feedback";
import { STATUS } from "@/lib/problem-meta";
import { CONFIDENCE, useProblemState, useTrack } from "@/lib/tracking";
import type { ProblemStatus } from "@/lib/types";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

const ORDER: ProblemStatus[] = ["solved", "attempted", "stuck", "revise_later", "todo"];

/** Coloured status dot that opens a quick picker. Choosing "Solved" asks for confidence. */
export function StatusControl({
  problemId,
  server,
  size = "sm",
}: {
  problemId: string;
  server: { status: ProblemStatus; confidence: number | null };
  size?: "sm" | "lg";
}) {
  const { user } = useAuth();
  const { status, confidence } = useProblemState(problemId, server);
  const { update } = useTrack();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"status" | "confidence">("status");
  const ref = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && !menu.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onScroll = () => setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll);
    };
  }, [open]);

  const pick = (s: ProblemStatus) => {
    click(user?.settings);
    if (s === "solved") {
      setStep("confidence");
      return;
    }
    setOpen(false);
    void update(problemId, { status: s }, { prev: status }).catch(() => {});
  };

  const solveWith = (c: number | null) => {
    setOpen(false);
    void update(problemId, { status: "solved", ...(c !== null ? { confidence: c } : {}) }, { prev: status, origin: originOf(btn.current) }).catch(() => {});
  };

  const st = STATUS[status];

  return (
    <div ref={ref} className="relative" onClick={(e) => e.stopPropagation()}>
      <motion.button
        ref={btn}
        type="button"
        whileTap={{ scale: 0.85 }}
        onClick={() => {
          setStep("status");
          const r = btn.current?.getBoundingClientRect();
          // Rendered in a portal (rows are separate stacking layers); keep it on screen.
          if (r) setPos({ top: Math.min(r.bottom + 6, window.innerHeight - 330), left: Math.min(r.left, window.innerWidth - 240) });
          setOpen((o) => !o);
        }}
        aria-label={`Status: ${st.label}. Change status`}
        aria-expanded={open}
        className={cn(
          "grid shrink-0 place-items-center rounded-full border border-transparent transition-all hover:border-[var(--glass-border)] hover:bg-foreground/[0.06]",
          size === "lg" ? "size-9" : "size-6",
        )}
      >
        <motion.span
          key={status}
          initial={{ scale: 0.4 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 500, damping: 18 }}
          className={cn("grid place-items-center rounded-full", size === "lg" ? "size-4" : "size-2.5", st.dot)}
        >
          {status === "solved" && size === "lg" && <Check className="size-3 text-background" strokeWidth={3} />}
        </motion.span>
      </motion.button>

      {typeof document !== "undefined" &&
        createPortal(
      <AnimatePresence>
        {open && pos && (
          <motion.div
            ref={menu}
            onClick={(e) => e.stopPropagation()}
            style={{ top: pos.top, left: pos.left }}
            initial={{ opacity: 0, y: -4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.96 }}
            transition={{ duration: 0.14 }}
            className="glass-strong fixed z-[60] w-56 origin-top-left rounded-2xl p-1.5"
            role="menu"
          >
            <AnimatePresence mode="wait" initial={false}>
              {step === "status" ? (
                <motion.div key="s" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }}>
                  {ORDER.map((s) => (
                    <button
                      key={s}
                      role="menuitemradio"
                      aria-checked={s === status}
                      onClick={() => pick(s)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-foreground/[0.07]"
                    >
                      <span className={cn("size-2.5 rounded-full", STATUS[s].dot)} />
                      <span className="flex-1">{STATUS[s].label}</span>
                      {s === status && <Check className="size-3.5 text-primary" />}
                    </button>
                  ))}
                </motion.div>
              ) : (
                <motion.div key="c" initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 8 }}>
                  <p className="px-3 pb-1 pt-1.5 text-xs font-medium text-muted-foreground">{"How did it go?"}</p>
                  {CONFIDENCE.map((c) => (
                    <button
                      key={c.value}
                      onClick={() => solveWith(c.value)}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-foreground/[0.07]",
                        confidence === c.value && "bg-primary/10",
                      )}
                    >
                      <span className="figures text-xs text-string">{c.value}</span>
                      <span className="flex-1">{c.label}</span>
                      <span className="text-[10px] text-muted-foreground">{c.hint}</span>
                    </button>
                  ))}
                  <button onClick={() => solveWith(null)} className="w-full rounded-xl px-3 py-1.5 text-left text-xs font-medium text-muted-foreground hover:text-foreground">
                    skip →
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}
