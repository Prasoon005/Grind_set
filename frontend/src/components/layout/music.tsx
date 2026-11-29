"use client";

/** Focus music button + mixer, with a small visualiser that moves with the sound. */
import { Headphones, Pause, Play } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { ambienceAnalyser, ambienceState, CHANNELS, PRESETS, serverAmbience, setMix, setVolume, startAmbience, stopAmbience, subscribeAmbience } from "@/lib/ambience";
import { useMotionEnabled } from "@/lib/hooks";
import { cn } from "@/lib/utils";

export const useAmbience = () => useSyncExternalStore(subscribeAmbience, ambienceState, serverAmbience);

export function Visualiser({ bars = 12, className }: { bars?: number; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const motionOn = useMotionEnabled();
  const { playing } = useAmbience();

  useEffect(() => {
    if (!playing || !motionOn) return;
    let frame = 0;
    const data = new Uint8Array(32);
    const draw = () => {
      ambienceAnalyser()?.getByteFrequencyData(data);
      box.current?.childNodes.forEach((node, i) => {
        (node as HTMLElement).style.transform = `scaleY(${Math.max(0.12, data[(i * 2) % data.length] / 200)})`;
      });
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [playing, motionOn]);

  return (
    <div ref={box} aria-hidden className={cn("flex h-8 items-end gap-0.5", className)}>
      {Array.from({ length: bars }).map((_, i) => (
        <span key={i} className="h-full w-1 origin-bottom scale-y-[0.12] rounded-full bg-primary/80 transition-transform duration-75" />
      ))}
    </div>
  );
}

export function Mixer({ compact = false }: { compact?: boolean }) {
  const { playing, mix, volume } = useAmbience();
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <Button size="sm" onClick={() => (playing ? stopAmbience() : startAmbience())}>
          {playing ? <Pause /> : <Play />} {playing ? "Pause" : "Play"}
        </Button>
        <Visualiser bars={compact ? 8 : 14} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((p) => {
          const on = CHANNELS.every((c) => mix[c.id] === p.mix[c.id]);
          return (
            <button
              key={p.id}
              aria-pressed={on}
              onClick={() => {
                setMix(p.mix);
                startAmbience();
              }}
              className={cn("rounded-full border px-3 py-1 text-xs transition-colors", on ? "border-primary bg-primary/15" : "border-[var(--glass-border)] text-muted-foreground hover:text-foreground")}
            >
              {p.name}
            </button>
          );
        })}
      </div>
      {CHANNELS.map((c) => (
        <label key={c.id} className="flex items-center gap-3 text-xs">
          <span className="w-24 text-muted-foreground">{c.name}</span>
          <input type="range" min={0} max={1} step={0.05} value={mix[c.id]} onChange={(e) => setMix({ ...mix, [c.id]: Number(e.target.value) })} className="flex-1 accent-[var(--primary)]" />
        </label>
      ))}
      <label className="flex items-center gap-3 border-t pt-3 text-xs">
        <span className="w-24 font-medium">Volume</span>
        <input type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => setVolume(Number(e.target.value))} className="flex-1 accent-[var(--primary)]" />
      </label>
    </div>
  );
}

export function MusicButton() {
  const { playing } = useAmbience();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div ref={ref} className="relative shrink-0" data-tour="music">
      <Button variant="ghost" size="icon" onClick={() => setOpen((o) => !o)} aria-label="Focus music" aria-expanded={open} title="Focus music" className={cn(playing && "text-primary")}>
        <Headphones />
        {playing && <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-string" />}
      </Button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="glass-strong fixed right-3 top-14 z-50 w-72 rounded-2xl p-4 sm:absolute sm:right-0 sm:top-11">
            <p className="mb-3 text-sm font-semibold">Focus music</p>
            <Mixer compact />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
