"use client";

/** Small live demos on the landing page. Illustrations only: no account or server needed. */
import { BookOpen, Brain, Check, Lightbulb, Lock, Shuffle, TriangleAlert, Wand2, Zap } from "lucide-react";
import { AnimatePresence, motion, useInView, useMotionValue, useSpring, useTransform } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useMotionEnabled } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { Window } from "./shared";

const kw = "text-keyword";
const fn = "text-function";
const num = "text-number";

const CODE: [string, React.ReactNode][] = [
  ["1", <><span className={kw}>int</span> <span className={fn}>search</span>(vector&lt;<span className={kw}>int</span>&gt;&amp; a, <span className={kw}>int</span> x) {"{"}</>],
  ["2", <>{"    "}<span className={kw}>int</span> lo = <span className={num}>0</span>, hi = a.size() - <span className={num}>1</span>;</>],
  ["3", <>{"    "}<span className={kw}>while</span> (lo &lt;= hi) {"{"}</>],
  ["4", <>{"        "}<span className={kw}>int</span> mid = lo + (hi - lo) / <span className={num}>2</span>;</>],
  ["5", <>{"        "}<span className={kw}>if</span> (a[mid] == x) <span className={kw}>return</span> mid;</>],
  ["6", <>{"        "}a[mid] &lt; x ? lo = mid + <span className={num}>1</span> : hi = mid - <span className={num}>1</span>;</>],
  ["7", <>{"    }"}</>],
  ["8", <>{"    "}<span className={kw}>return</span> -<span className={num}>1</span>;</>],
  ["9", <>{"}"}</>],
];

/** The hero's floating editor: tilts towards the pointer, then shows an "Accepted" pop. */
export function HeroEditor() {
  const motionOn = useMotionEnabled();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rx = useSpring(useTransform(y, [-0.5, 0.5], [9, -9]), { stiffness: 120, damping: 18 });
  const ry = useSpring(useTransform(x, [-0.5, 0.5], [-11, 11]), { stiffness: 120, damping: 18 });

  return (
    <div
      className="relative [perspective:1200px]"
      onPointerMove={(e) => {
        if (!motionOn || e.pointerType !== "mouse") return;
        const r = e.currentTarget.getBoundingClientRect();
        x.set((e.clientX - r.left) / r.width - 0.5);
        y.set((e.clientY - r.top) / r.height - 0.5);
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
    >
      <motion.div style={{ rotateX: rx, rotateY: ry }}>
        <Window title="binary_search.cpp">
          <pre className="overflow-x-auto p-5 font-mono text-[12px] leading-7 sm:text-[13px]">
            {CODE.map(([n, line], i) => (
              <motion.div key={n} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.5 + i * 0.09 }}>
                <span className="mr-4 inline-block w-4 select-none text-right text-comment">{n}</span>
                {line}
              </motion.div>
            ))}
          </pre>
        </Window>
      </motion.div>
      <motion.div initial={{ opacity: 0, scale: 0.6, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ delay: 1.6, type: "spring" }} className="glass-strong absolute -bottom-6 right-3 flex items-center gap-3 rounded-2xl px-4 py-3 shadow-[0_0_40px_-8px_var(--syntax-string)]">
        <span className="grid size-8 place-items-center rounded-full bg-string/20 text-string">
          <Check className="size-4" />
        </span>
        <span className="text-left">
          <span className="block font-mono text-sm font-semibold text-string">Accepted</span>
          <span className="block text-[11px] text-muted-foreground">+15 XP · back for revision tomorrow</span>
        </span>
      </motion.div>
    </div>
  );
}

const ROUGH = "sorted array so binary search. careful: mid can overflow, use lo + (hi-lo)/2. O(log n)";

/** Rough note on the left becomes a structured one on the right. */
export function NotesDemo() {
  const [done, setDone] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, margin: "-120px" });
  useEffect(() => {
    if (!seen) return;
    const t = setTimeout(() => setDone(true), 1400);
    return () => clearTimeout(t);
  }, [seen]);

  return (
    <div ref={ref} className="grid items-stretch gap-4 md:grid-cols-2">
      <Window title="your rough note">
        <p className="p-6 font-mono text-sm leading-7">{ROUGH}</p>
        <div className="px-6 pb-6">
          <Button size="sm" variant="glass" onClick={() => setDone((d) => !d)}>
            <Wand2 /> {done ? "Show it again" : "Structure it"}
          </Button>
        </div>
      </Window>
      <Window title="structured note">
        <div className="min-h-52 space-y-3 p-6 text-sm">
          <AnimatePresence mode="wait">
            {done ? (
              <motion.div key="done" className="space-y-3" initial="hidden" animate="show" exit={{ opacity: 0 }} variants={{ show: { transition: { staggerChildren: 0.18 } } }}>
                {[
                  [Lightbulb, "Spot the clue", "The array is sorted.", "text-number"],
                  [Brain, "Approach", "Halve the search space each step.", "text-function"],
                  [TriangleAlert, "Mistake to avoid", "(lo + hi) can overflow. Use lo + (hi − lo) / 2.", "text-destructive"],
                  [BookOpen, "Complexity", "O(log n) time, O(1) space.", "text-string"],
                ].map(([Icon, title, text, color]) => {
                  const I = Icon as React.ElementType;
                  return (
                    <motion.div key={title as string} variants={{ hidden: { opacity: 0, x: 16 }, show: { opacity: 1, x: 0 } }}>
                      <p className={cn("flex items-center gap-1.5 text-xs font-semibold", color as string)}>
                        <I className="size-3.5" /> {title as string}
                      </p>
                      <p>{text as string}</p>
                    </motion.div>
                  );
                })}
              </motion.div>
            ) : (
              <motion.div key="wait" exit={{ opacity: 0 }} className="flex h-40 items-center justify-center gap-1.5" aria-hidden>
                {[0, 1, 2].map((i) => (
                  <motion.span key={i} className="size-2 rounded-full bg-primary" animate={{ opacity: [0.2, 1, 0.2], y: [0, -6, 0] }} transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }} />
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </Window>
    </div>
  );
}

const DECK = ["Two Sum", "Coin Change", "Number of Islands", "Merge Intervals", "Valid Parentheses", "Word Ladder"];

/** Revise 2: deal two cards. */
export function ReviseDemo() {
  const [round, setRound] = useState(0);
  const hand = [DECK[(round * 2) % DECK.length], DECK[(round * 2 + 1) % DECK.length]];
  return (
    <div className="flex flex-col items-center gap-8">
      <div className="relative flex h-56 w-full max-w-lg items-center justify-center">
        <div aria-hidden className="glass absolute h-48 w-36 -rotate-6 rounded-3xl opacity-40" />
        <div aria-hidden className="glass absolute h-48 w-36 rotate-6 rounded-3xl opacity-40" />
        <AnimatePresence mode="popLayout">
          {hand.map((title, i) => (
            <motion.div
              key={`${round}-${title}`}
              initial={{ y: -40, rotate: 0, opacity: 0, x: 0 }}
              animate={{ y: 0, rotate: i ? 8 : -8, x: i ? 88 : -88, opacity: 1 }}
              exit={{ y: 60, opacity: 0 }}
              transition={{ type: "spring", stiffness: 220, damping: 20, delay: i * 0.12 }}
              className="glass-strong absolute flex h-48 w-36 flex-col justify-between rounded-3xl p-4"
            >
              <span className="font-mono text-[10px] text-comment">solved {12 + ((round + i) % 3) * 9} days ago</span>
              <span className="text-balance text-lg font-semibold leading-tight">{title}</span>
              <span className="font-mono text-xs text-function">recall the idea →</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <Button size="lg" onClick={() => setRound((r) => r + 1)}>
        <Shuffle /> Deal 2 more
      </Button>
    </div>
  );
}

/** Type "pq" and watch it expand, like the editor does. */
export function SnippetDemo() {
  const [step, setStep] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { margin: "-100px" });
  useEffect(() => {
    if (!seen) return;
    const t = setInterval(() => setStep((s) => (s + 1) % 7), 800);
    return () => clearInterval(t);
  }, [seen]);

  return (
    <div ref={ref}>
      <Window title="solution.cpp">
        <div className="h-36 p-5 font-mono text-sm leading-7">
          {step < 4 ? (
            <>
              <p>
                {"pq".slice(0, Math.min(step, 2))}
                <span className="inline-block h-4 w-2 translate-y-0.5 animate-blink bg-foreground/80" />
              </p>
              {step >= 2 && (
                <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="glass mt-1 inline-block rounded-xl px-3 py-1 text-xs">
                  <span className="text-keyword">pq</span> → min-heap priority_queue <kbd className="ml-2 rounded border px-1">Tab</kbd>
                </motion.div>
              )}
            </>
          ) : (
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <span className="text-function">priority_queue</span>&lt;<span className="text-keyword">int</span>, vector&lt;<span className="text-keyword">int</span>&gt;, greater&lt;<span className="text-keyword">int</span>&gt;&gt; pq;
            </motion.p>
          )}
        </div>
      </Window>
    </div>
  );
}

/** XP bar fills and badges unlock. */
export function GameDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, margin: "-100px" });
  return (
    <div ref={ref} className="glass rounded-3xl p-6 sm:p-8">
      <div className="flex items-center justify-between font-mono text-sm">
        <span className="flex items-center gap-2">
          <Zap className="size-4 text-number" /> Level 7 · Strategist
        </span>
        <span className="text-muted-foreground">next: level 8</span>
      </div>
      <div className="mt-3 h-3 overflow-hidden rounded-full bg-foreground/10">
        <motion.div className="h-full rounded-full bg-gradient-to-r from-function via-keyword to-number" initial={{ width: "8%" }} animate={{ width: seen ? "82%" : "8%" }} transition={{ duration: 1.6, ease: [0.22, 1, 0.36, 1] }} />
      </div>
      <div className="mt-6 grid grid-cols-4 gap-2">
        {["Arrays", "Graphs", "DP", "Trees"].map((t, i) => (
          <motion.div key={t} initial={{ scale: 0.7, opacity: 0.35 }} animate={seen && i < 3 ? { scale: [0.7, 1.12, 1], opacity: 1 } : {}} transition={{ delay: 0.6 + i * 0.35 }} className="rounded-2xl border border-[var(--glass-border)] bg-foreground/[0.04] py-4 text-center text-xs">
            <span className="mb-1 block text-2xl" aria-hidden>
              {i < 3 ? "🏅" : <Lock className="mx-auto size-6 text-muted-foreground" />}
            </span>
            {t}
          </motion.div>
        ))}
      </div>
    </div>
  );
}
