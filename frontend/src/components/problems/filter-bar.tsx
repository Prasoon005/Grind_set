"use client";

import { ArrowDownUp, Building2, CircleDot, ListChecks, LockOpen, Search, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { PopoverSelect } from "@/components/ui/popover-select";
import { DIFFICULTY, FILTER_PLATFORMS, fmt, PLATFORMS } from "@/lib/problem-meta";
import type { Company, Difficulty, Platform, SeedList } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";
import type { Filters } from "./use-filters";

const STATUS_OPTIONS = [
  { value: "unsolved", label: "Unsolved" },
  { value: "solved", label: "Solved" },
  { value: "attempted", label: "Attempted" },
  { value: "stuck", label: "Stuck" },
  { value: "revise", label: "Needs revision" },
];

const SORT_OPTIONS = [
  { value: "ladder", label: "Ladder (easy → hard)" },
  { value: "frequency", label: "Most asked" },
  { value: "difficulty", label: "Difficulty" },
  { value: "title", label: "A → Z" },
  { value: "newest", label: "Newest" },
];

function Chip({
  active,
  onClick,
  children,
  color,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  color?: string;
}) {
  return (
    <motion.button
      type="button"
      layout
      whileTap={{ scale: 0.94 }}
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "relative inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors duration-200",
        active ? "border-transparent text-foreground" : "border-[var(--glass-border)] text-muted-foreground hover:text-foreground",
      )}
      style={active && color ? { background: `color-mix(in oklab, ${color} 18%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${color} 45%, transparent)` } : undefined}
    >
      {children}
    </motion.button>
  );
}

function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [local, setLocal] = useState(value);
  const [prev, setPrev] = useState(value);
  if (value !== prev) {
    // URL changed elsewhere (e.g. "clear all"): sync the input.
    setPrev(value);
    setLocal(value);
  }
  useEffect(() => {
    if (local === value) return;
    const t = setTimeout(() => onChange(local), 250);
    return () => clearTimeout(t);
  }, [local, value, onChange]);

  return (
    <label className="glass flex h-10 flex-1 shrink-0 items-center gap-2 rounded-full px-4 focus-within:ring-4 focus-within:ring-primary/15">
      <Search className="size-4 text-muted-foreground" />
      <input
        value={local}
        onChange={(e) => setLocal(e.target.value)}
        placeholder="Title, LC # or CF id..."
        className="h-full w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground/60"
      />
      {local && (
        <button type="button" onClick={() => setLocal("")} aria-label="Clear search" className="text-muted-foreground hover:text-foreground">
          <X className="size-4" />
        </button>
      )}
    </label>
  );
}

export function FilterBar({
  filters,
  set,
  clear,
  activeCount,
  platformCounts,
  hideSort = false,
  extra,
  stacked = false,
}: {
  filters: Filters;
  set: (p: Partial<Filters>) => void;
  clear: () => void;
  activeCount: number;
  platformCounts?: Record<string, number>;
  hideSort?: boolean;
  extra?: React.ReactNode;
  /** In a narrow side column from xl up. */
  stacked?: boolean;
}) {
  const { data: companies } = useApi<Company[]>("/companies");
  const { data: lists } = useApi<SeedList[]>("/lists");

  const toggle = <T extends string>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const platforms = platformCounts ? FILTER_PLATFORMS.filter((p) => platformCounts[p]) : FILTER_PLATFORMS;

  return (
    <div className="space-y-3">
      <div className={cn("flex flex-col gap-2 sm:flex-row", stacked && "xl:flex-col")}>
        <SearchBox value={filters.q} onChange={(q) => set({ q })} />
        {!hideSort && (
          <PopoverSelect
            className={cn("sm:w-56", stacked && "xl:w-full")}
            value={filters.sort}
            onChange={(v) => set({ sort: v ?? "ladder" })}
            options={SORT_OPTIONS}
            placeholder="Sort"
            clearable={false}
            align="right"
            icon={<ArrowDownUp className="size-3.5 shrink-0" />}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => (
          <Chip
            key={d}
            active={filters.difficulty.includes(d)}
            onClick={() => set({ difficulty: toggle(filters.difficulty, d) })}
            color={d === "easy" ? "var(--syntax-string)" : d === "medium" ? "var(--syntax-number)" : "var(--destructive)"}
          >
            {DIFFICULTY[d].label}
          </Chip>
        ))}
        <Chip active={filters.free} onClick={() => set({ free: !filters.free })} color="var(--syntax-string)">
          <LockOpen className="size-3.5" /> Free only
        </Chip>
        <span className="mx-1 hidden h-5 w-px bg-border sm:block" />
        {platforms.map((p: Platform) => (
          <Chip key={p} active={filters.platform.includes(p)} onClick={() => set({ platform: toggle(filters.platform, p) })} color={PLATFORMS[p].color}>
            <span className="size-1.5 rounded-full" style={{ background: PLATFORMS[p].color }} />
            {PLATFORMS[p].label}
            {platformCounts?.[p] ? <span className="font-mono text-[10px] opacity-60">{fmt.format(platformCounts[p])}</span> : null}
          </Chip>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <PopoverSelect
          className={cn("w-40", stacked && "xl:w-full")}
          value={filters.status}
          onChange={(v) => set({ status: v })}
          options={STATUS_OPTIONS}
          placeholder="Any status"
          icon={<CircleDot className="size-3.5 shrink-0" />}
        />
        <PopoverSelect
          className={cn("w-48", stacked && "xl:w-full")}
          value={filters.company}
          onChange={(v) => set({ company: v })}
          options={(companies ?? []).filter((c) => c.problem_count > 0).map((c) => ({ value: c.slug, label: c.name, hint: fmt.format(c.problem_count) }))}
          placeholder="Any company"
          searchable
          icon={<Building2 className="size-3.5 shrink-0" />}
        />
        <PopoverSelect
          className={cn("w-44", stacked && "xl:w-full")}
          value={filters.list}
          onChange={(v) => set({ list: v })}
          options={(lists ?? []).map((l) => ({ value: l.slug, label: l.name, hint: String(l.problem_count) }))}
          placeholder="Any list"
          icon={<ListChecks className="size-3.5 shrink-0" />}
        />
        {extra}
        <AnimatePresence>
          {activeCount > 0 && (
            <motion.button
              type="button"
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -6 }}
              onClick={clear}
              className="ml-auto inline-flex h-8 items-center gap-1 rounded-full px-3 font-mono text-xs text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" /> clear {activeCount}
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
