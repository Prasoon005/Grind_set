"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { HeatDay } from "@/lib/types";
import { cn } from "@/lib/utils";

const WEEKS = 53;
const DAY_LABELS = ["", "Mon", "", "Wed", "", "Fri", ""];

function level(n: number) {
  if (n <= 0) return 0;
  if (n === 1) return 1;
  if (n <= 3) return 2;
  if (n <= 5) return 3;
  return 4;
}
const LEVEL_BG = [
  "bg-foreground/[0.06]",
  "bg-[color-mix(in_oklab,var(--syntax-string)_30%,transparent)]",
  "bg-[color-mix(in_oklab,var(--syntax-string)_55%,transparent)]",
  "bg-[color-mix(in_oklab,var(--syntax-string)_80%,transparent)]",
  "bg-string shadow-[0_0_8px_var(--syntax-string)]",
];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** GitHub-style year heatmap (local days, weeks start Sunday). */
export function Heatmap({ days, todayIso }: { days: HeatDay[]; todayIso?: string }) {
  const [hover, setHover] = useState<{ d: string; x: number; y: number; data?: HeatDay } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // Squares grow or shrink so the year fills the card it sits in.
  const [box, setBox] = useState(11);
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const fit = () => setBox(Math.max(9, Math.min(22, Math.floor((el.clientWidth - 32) / WEEKS) - 3)));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { grid, months, total, activeDays } = useMemo(() => {
    const byDay = new Map(days.map((d) => [d.day, d]));
    const today = todayIso ? new Date(`${todayIso}T00:00:00`) : new Date();
    today.setHours(0, 0, 0, 0);
    const start = new Date(today);
    start.setDate(start.getDate() - (WEEKS - 1) * 7 - today.getDay()); // Sunday, 52 weeks back
    const cols: { date: string; future: boolean }[][] = [];
    const monthLabels: { col: number; label: string }[] = [];
    const cur = new Date(start);
    for (let w = 0; w < WEEKS; w++) {
      const col = [];
      for (let d = 0; d < 7; d++) {
        if (d === 0 && cur.getDate() <= 7) monthLabels.push({ col: w, label: cur.toLocaleDateString(undefined, { month: "short" }) });
        col.push({ date: iso(cur), future: cur > today });
        cur.setDate(cur.getDate() + 1);
      }
      cols.push(col);
    }
    const tot = days.reduce((a, d) => a + d.solved, 0);
    return { grid: cols.map((c) => c.map((cell) => ({ ...cell, data: byDay.get(cell.date) }))), months: monthLabels, total: tot, activeDays: days.filter((d) => d.solved + d.revised > 0).length };
  }, [days, todayIso]);

  return (
    <div ref={rootRef} className="relative">
      <div className="mb-3 flex items-baseline justify-between text-sm text-muted-foreground">
        <span>
          <span className="figures font-semibold text-foreground">{total}</span> solved in the last year, on <span className="figures font-semibold text-foreground">{activeDays}</span> active days
        </span>
        <span className="hidden items-center gap-1 sm:flex">
          Less
          {LEVEL_BG.map((c, i) => (
            <span key={i} className={cn("size-2.5 rounded-[3px]", c)} />
          ))}
          More
        </span>
      </div>

      <div className="overflow-x-auto pb-1 [scrollbar-width:thin]">
        <div className="inline-flex gap-2">
          <div className="grid grid-rows-[12px_repeat(7,minmax(0,1fr))] gap-[3px] pt-0 text-[10px] text-muted-foreground">
            <span />
            {DAY_LABELS.map((l, i) => (
              <span key={i} className="flex items-center leading-none" style={{ height: box }}>
                {l}
              </span>
            ))}
          </div>
          <div>
            <div className="relative mb-[3px] h-[12px] text-[10px] text-muted-foreground">
              {months.map((m) => (
                <span key={`${m.col}-${m.label}`} className="absolute" style={{ left: m.col * (box + 3) }}>
                  {m.label}
                </span>
              ))}
            </div>
            <div className="flex gap-[3px]" onMouseLeave={() => setHover(null)}>
              {grid.map((col, ci) => (
                <div key={ci} className="flex flex-col gap-[3px]">
                  {col.map((cell) => {
                    const n = (cell.data?.solved ?? 0) + (cell.data?.revised ?? 0);
                    return (
                      <motion.span
                        key={cell.date}
                        initial={{ opacity: 0, scale: 0.4 }}
                        animate={{ opacity: cell.future ? 0 : 1, scale: 1 }}
                        transition={{ delay: ci * 0.012, duration: 0.25 }}
                        onMouseEnter={(e) => {
                          const root = rootRef.current;
                          if (cell.future || !root) return;
                          // Tooltip coordinates are relative to the heatmap's own container.
                          const r = e.currentTarget.getBoundingClientRect();
                          const host = root.getBoundingClientRect();
                          setHover({ d: cell.date, x: r.left - host.left + r.width / 2, y: r.top - host.top, data: cell.data });
                        }}
                        style={{ width: box, height: box }}
                        className={cn("rounded-[3px] transition-transform hover:scale-125", LEVEL_BG[level(n)], cell.date === todayIso && "ring-1 ring-foreground/40")}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="pointer-events-none absolute inset-0">
        <AnimatePresence>
          {hover && (
            <motion.div
              key={hover.d}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              className="glass-strong absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg px-3 py-1.5 figures text-xs"
              style={{ left: hover.x, top: hover.y - 6 }}
            >
              <span className="text-string">{hover.data?.solved ?? 0} solved</span>
              {hover.data?.revised ? <span>, {hover.data.revised} revised</span> : null}
              {hover.data?.minutes ? <span className="text-muted-foreground">, {hover.data.minutes}m</span> : null}
              <span className="text-muted-foreground">, {new Date(`${hover.d}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
