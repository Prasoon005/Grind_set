"use client";

/**
 * Drifting route lines: a fan of curved tracks in the metro colours, each with a lit segment
 * travelling along it. Lives behind big moments (hero follow-up, final call to action).
 * Pure SVG + motion; still lines with motion off.
 */
import { motion } from "motion/react";
import { useMotionEnabled } from "@/lib/hooks";
import { cn } from "@/lib/utils";

const COLORS = ["var(--line-blue)", "var(--line-green)", "var(--line-yellow)", "var(--line-red)", "var(--line-pink)", "var(--line-blue)"];

function paths(side: 1 | -1, count: number) {
  return Array.from({ length: count }, (_, i) => {
    const o = i * 9;
    // a long S-curve sweeping across the box, offset per line
    const d = `M${-380 + o * side} ${-189 - o * 1.2}C${-380 + o * side} ${-189 - o * 1.2} ${-312 + o * side} ${216 - o * 1.2} ${152 + o * side} ${343 - o * 1.2}C${616 + o * side} ${470 - o * 1.2} ${684 + o * side} ${875 - o * 1.2} ${684 + o * side} ${875 - o * 1.2}`;
    return { d, color: COLORS[i % COLORS.length], width: 0.6 + i * 0.05, i };
  });
}

function Fan({ side, count, motionOn }: { side: 1 | -1; count: number; motionOn: boolean }) {
  return (
    <svg className="absolute inset-0 h-full w-full" viewBox="-400 -220 1100 1100" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden>
      {paths(side, count).map((p) => (
        <g key={p.i}>
          <path d={p.d} stroke={p.color} strokeWidth={p.width} strokeOpacity={0.12 + (p.i / count) * 0.12} />
          {motionOn && (
            <motion.path
              d={p.d}
              stroke={p.color}
              strokeWidth={p.width + 1.2}
              strokeLinecap="round"
              initial={{ pathLength: 0.08, pathOffset: 0, opacity: 0 }}
              animate={{ pathOffset: [0, 1], opacity: [0, 0.9, 0.9, 0] }}
              transition={{ duration: 9 + (p.i % 7) * 1.7, repeat: Infinity, ease: "linear", delay: (p.i * 0.83) % 6 }}
            />
          )}
        </g>
      ))}
    </svg>
  );
}

export function FlowPaths({ className, count = 18 }: { className?: string; count?: number }) {
  const motionOn = useMotionEnabled();
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      <Fan side={1} count={count} motionOn={motionOn} />
      <Fan side={-1} count={count} motionOn={motionOn} />
    </div>
  );
}
