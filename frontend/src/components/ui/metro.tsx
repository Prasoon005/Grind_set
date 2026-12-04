"use client";

import { motion } from "motion/react";
import { useMotionEnabled } from "@/lib/hooks";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------
   Metro Map primitives. Topics are lines, problems are stations.
   Every line colour comes from the --line-* tokens in globals.css.
   ------------------------------------------------------------------ */

export const LINES = ["red", "blue", "yellow", "green", "violet", "magenta", "pink", "grey"] as const;
export type LineName = (typeof LINES)[number];

const FIXED: Record<string, LineName> = {
  arrays: "blue",
  strings: "pink",
  hashing: "magenta",
  "two-pointers": "yellow",
  "sliding-window": "yellow",
  "binary-search": "green",
  "linked-list": "violet",
  stacks: "red",
  "stack-queue": "red",
  trees: "green",
  graphs: "red",
  "dynamic-programming": "violet",
  dp: "violet",
  greedy: "yellow",
  backtracking: "magenta",
  heaps: "blue",
  tries: "pink",
  math: "grey",
  "bit-manipulation": "grey",
};

/** The fixed line colour a topic rides on (stable across the whole app). */
export function lineOf(slug: string): LineName {
  if (FIXED[slug]) return FIXED[slug];
  let h = 0;
  for (let i = 0; i < slug.length; i++) h = (h * 31 + slug.charCodeAt(i)) >>> 0;
  return LINES[h % (LINES.length - 1)];
}

export const lineVar = (l: LineName) => `var(--line-${l})`;

type StationState = "visited" | "current" | "ahead";

/** One station marker: a ringed dot, or an interchange ring for "you are here". */
export function Station({ state, color, size = 12, className }: { state: StationState; color: string; size?: number; className?: string }) {
  const motionOn = useMotionEnabled();
  if (state === "current")
    return (
      <span className={cn("relative grid shrink-0 place-items-center", className)} style={{ width: size + 6, height: size + 6 }}>
        {motionOn && (
          <motion.span
            aria-hidden
            className="absolute inset-0 rounded-full"
            style={{ border: `2px solid ${color}` }}
            animate={{ scale: [1, 1.7], opacity: [0.7, 0] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: "easeOut" }}
          />
        )}
        <span className="block rounded-full bg-background" style={{ width: size + 6, height: size + 6, border: "3px solid var(--foreground)" }} />
      </span>
    );
  return (
    <span
      className={cn("block shrink-0 rounded-full", className)}
      style={{
        width: size,
        height: size,
        background: state === "visited" ? "var(--background)" : color,
        border: state === "visited" ? `3px solid ${color}` : "none",
        opacity: state === "ahead" ? 0.35 : 1,
        transform: state === "ahead" ? "scale(0.6)" : undefined,
      }}
    />
  );
}

/**
 * A topic as a horizontal metro line: the ridden part in full colour, the rest faded,
 * with `stations` evenly spaced stops and an interchange ring where you are now.
 */
export function MetroLine({
  line,
  solved,
  total,
  stations = 8,
  className,
}: {
  line: LineName;
  solved: number;
  total: number;
  stations?: number;
  className?: string;
}) {
  const motionOn = useMotionEnabled();
  const color = lineVar(line);
  const frac = total > 0 ? Math.min(1, solved / total) : 0;
  // Most lines are early in the journey, so a solved problem always shows some ridden track.
  const ridden = solved > 0 ? Math.max(frac, 0.03) : 0;
  return (
    <div className={cn("relative flex h-6 items-center", className)} role="img" aria-label={`${solved} of ${total} solved`}>
      <span aria-hidden className="absolute inset-x-1.5 h-1.5 rounded-full" style={{ background: color, opacity: 0.22 }} />
      <motion.span
        aria-hidden
        className="absolute left-1.5 h-1.5 origin-left rounded-full"
        style={{ background: color, width: `calc((100% - 0.75rem) * ${ridden})` }}
        initial={motionOn ? { scaleX: 0 } : false}
        animate={{ scaleX: 1 }}
        transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
      />
      <div className="relative flex w-full items-center justify-between">
        {Array.from({ length: stations }).map((_, i) => {
          const at = i / Math.max(1, stations - 1);
          // the "you are here" ring covers any stop right next to it
          const hidden = Math.abs(at - ridden) < 0.6 / Math.max(1, stations - 1);
          return <Station key={i} color={color} size={11} state={at <= ridden ? "visited" : "ahead"} className={hidden ? "invisible" : undefined} />;
        })}
      </div>
      {/* you are here: sits exactly where the ridden track ends */}
      <span aria-hidden className="absolute -translate-x-1/2" style={{ left: `calc(0.375rem + (100% - 0.75rem) * ${ridden})` }}>
        <Station state={solved > 0 ? "current" : "visited"} color={color} size={11} />
      </span>
    </div>
  );
}

/** The 1 / 3 / 7 / 21-day revision schedule drawn as a short line with its stops. */
export function RevisionRoute({ stage = 0, className }: { stage?: number; className?: string }) {
  const stops = ["Solved", "1d", "3d", "7d", "21d", "Mastered"];
  const color = lineVar("violet");
  return (
    <div className={cn("w-full", className)}>
      <div className="relative flex items-center justify-between">
        <span aria-hidden className="absolute inset-x-1 h-1 rounded-full" style={{ background: color, opacity: 0.25 }} />
        {stops.map((s, i) => (
          <Station key={s} color={color} size={10} state={i < stage ? "visited" : i === stage ? "current" : "ahead"} />
        ))}
      </div>
      <div className="figures mt-2 flex justify-between text-xs text-muted-foreground" aria-label="Reviews after 1, 3, 7 and 21 days, then mastered">
        {stops.map((s) => (
          <span key={s}>{s}</span>
        ))}
      </div>
    </div>
  );
}
