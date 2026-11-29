"use client";

/**
 * Small hand-drawn SVG/CSS charts. One series each, so one accent colour and no legend; the card title
 * names it. Text wears text tokens, every value is reachable by hover/focus and in the table view.
 */
import { motion } from "motion/react";
import { useState } from "react";
import { cn } from "@/lib/utils";

/** Radar of 0-100 scores. */
export function Radar({ data }: { data: { label: string; short: string; value: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const w = 420;
  const h = 320;
  const cx = w / 2;
  const cy = h / 2;
  const r = 112;
  const at = (i: number, value: number) => {
    const a = (Math.PI * 2 * i) / data.length - Math.PI / 2;
    return [cx + Math.cos(a) * r * (value / 100), cy + Math.sin(a) * r * (value / 100)] as const;
  };
  const shape = data.map((d, i) => at(i, d.value).join(",")).join(" ");
  const active = hover === null ? null : data[hover];

  return (
    <figure className="relative">
      <svg viewBox={`0 0 ${w} ${h}`} className="mx-auto w-full max-w-md" role="img" aria-label={`Topic strength: ${data.map((d) => `${d.label} ${d.value}`).join(", ")}`}>
        {[25, 50, 75, 100].map((ring) => (
          <polygon key={ring} points={data.map((_, i) => at(i, ring).join(",")).join(" ")} fill="none" stroke="currentColor" strokeOpacity={0.12} />
        ))}
        {data.map((d, i) => {
          const [x, y] = at(i, 100);
          const [lx, ly] = at(i, 122);
          return (
            <g key={d.label}>
              <line x1={cx} y1={cy} x2={x} y2={y} stroke="currentColor" strokeOpacity={0.1} />
              <text x={lx} y={ly} textAnchor={Math.abs(lx - cx) < 10 ? "middle" : lx > cx ? "start" : "end"} dominantBaseline="middle" className="fill-muted-foreground font-mono text-[11px]">
                {d.short}
              </text>
            </g>
          );
        })}
        <motion.polygon points={shape} fill="var(--primary)" fillOpacity={0.18} stroke="var(--primary)" strokeWidth={2} strokeLinejoin="round" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} style={{ transformOrigin: `${cx}px ${cy}px` }} />
        {data.map((d, i) => {
          const [x, y] = at(i, d.value);
          return (
            <g key={d.label} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0} aria-label={`${d.label}: ${d.value} out of 100`} className="outline-none">
              <circle cx={x} cy={y} r={14} fill="transparent" />
              <circle cx={x} cy={y} r={hover === i ? 6 : 4} fill="var(--primary)" stroke="var(--background)" strokeWidth={2} />
            </g>
          );
        })}
      </svg>
      <figcaption className="h-5 text-center font-mono text-xs text-muted-foreground">{active ? `${active.label}: ${active.value} / 100` : "hover a point"}</figcaption>
    </figure>
  );
}

/** Vertical bars over time. */
export function Columns({ data, unit }: { data: { label: string; full: string; value: number }[]; unit: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const shown = hover ?? data.length - 1;
  return (
    <figure>
      <figcaption className="mb-2 h-5 font-mono text-xs text-muted-foreground">
        {data[shown] ? `${data[shown].full}: ${data[shown].value} ${unit}` : ""}
      </figcaption>
      <div className="flex h-40 items-end gap-0.5 border-b border-foreground/15" onPointerLeave={() => setHover(null)}>
        {data.map((d, i) => (
          <button key={d.full} type="button" onPointerEnter={() => setHover(i)} onFocus={() => setHover(i)} aria-label={`${d.full}: ${d.value} ${unit}`} className="flex h-full flex-1 items-end justify-center outline-none">
            <motion.span
              className={cn("w-full max-w-8 rounded-t", hover === i ? "bg-primary" : "bg-primary/70")}
              initial={{ height: 0 }}
              animate={{ height: d.value ? `${Math.max(3, (d.value / max) * 100)}%` : 0 }}
              transition={{ delay: i * 0.02 }}
            />
          </button>
        ))}
      </div>
      <div className="mt-1 flex gap-0.5 font-mono text-[10px] text-muted-foreground">
        {data.map((d, i) => (
          <span key={d.full} className="flex-1 text-center">
            {i % 3 === (data.length - 1) % 3 ? d.label : ""}
          </span>
        ))}
      </div>
    </figure>
  );
}

/** Horizontal bars with the value written at the end. */
export function Bars({ data }: { data: { label: string; value: number; text?: string; color?: string }[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="space-y-2">
      {data.map((d, i) => (
        <li key={d.label} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm" title={`${d.label}: ${d.text ?? d.value}`}>
          <span className="truncate">{d.label}</span>
          <span className="h-3">
            <motion.span className="block h-full rounded-r bg-primary" style={{ background: d.color }} initial={{ width: 0 }} animate={{ width: `${(d.value / max) * 100}%` }} transition={{ delay: i * 0.03 }} />
          </span>
          <span className="w-14 text-right font-mono text-xs text-muted-foreground">{d.text ?? d.value}</span>
        </li>
      ))}
    </ul>
  );
}
