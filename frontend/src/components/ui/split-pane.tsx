"use client";

/**
 * Two sections with a draggable divider (side by side from `lg` up, stacked below that).
 * The size is remembered per `storageKey`. Arrow keys move the divider; double-click resets it.
 */
import { Minus, Plus } from "lucide-react";
import { useRef } from "react";
import { useStoredNumber } from "@/lib/hooks";
import { cn } from "@/lib/utils";

const MIN = 20;
const MAX = 75;
const clamp = (v: number) => Math.min(MAX, Math.max(MIN, v));

export function SplitPane({ storageKey, initial = 40, left, right, className }: { storageKey: string; initial?: number; left: React.ReactNode; right: React.ReactNode; className?: string }) {
  const [size, setSize] = useStoredNumber(`grindset:split:${storageKey}`, initial);
  const box = useRef<HTMLDivElement>(null);
  const pct = clamp(size);

  const drag = (e: React.PointerEvent) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId) || !box.current) return;
    const r = box.current.getBoundingClientRect();
    setSize(Math.round(clamp(((e.clientX - r.left) / r.width) * 100) * 10) / 10);
  };

  return (
    <div
      ref={box}
      style={{ ["--split" as string]: `${pct}%` }}
      className={cn("grid min-h-0 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-3 lg:grid-cols-[var(--split)_6px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-1.5", className)}
    >
      <div className="flex min-h-0 min-w-0 flex-col [&>*]:min-h-0 [&>*]:flex-1">{left}</div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize sections (arrow keys, double-click to reset)"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        tabIndex={0}
        title="Drag to resize · double-click to reset"
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={drag}
        onDoubleClick={() => setSize(initial)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          setSize(clamp(pct + (e.key === "ArrowLeft" ? -3 : 3)));
        }}
        className="group hidden cursor-col-resize touch-none select-none items-center justify-center rounded-full outline-none lg:flex"
      >
        <span className="h-16 w-1 rounded-full bg-foreground/15 transition-all group-hover:h-28 group-hover:bg-primary group-focus-visible:h-28 group-focus-visible:bg-primary group-active:bg-primary" />
      </div>
      <div className="flex min-h-0 min-w-0 flex-col [&>*]:min-h-0 [&>*]:flex-1">{right}</div>
    </div>
  );
}

export const TEXT_SIZE = { min: 12, max: 24, initial: 15 };

/** A− / A+ for editors and reading panels; one shared, remembered size. */
export function useTextSize() {
  const [size, setSize] = useStoredNumber("grindset:text-size", TEXT_SIZE.initial);
  return [Math.min(TEXT_SIZE.max, Math.max(TEXT_SIZE.min, size)), setSize] as const;
}

export function TextSizeControl() {
  const [size, setSize] = useTextSize();
  const button = "grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-foreground/[0.08] hover:text-foreground disabled:opacity-30";
  return (
    <div className="flex items-center rounded-full bg-foreground/[0.05] p-0.5" role="group" aria-label="Text size">
      <button type="button" className={button} disabled={size <= TEXT_SIZE.min} onClick={() => setSize(size - 1)} aria-label="Smaller text">
        <Minus className="size-3.5" />
      </button>
      <span className="w-7 text-center font-mono text-[11px]" aria-live="polite">
        {size}
      </span>
      <button type="button" className={button} disabled={size >= TEXT_SIZE.max} onClick={() => setSize(size + 1)} aria-label="Larger text">
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}
