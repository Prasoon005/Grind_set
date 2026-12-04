"use client";

import { useEffect, useState } from "react";
import { useMotionEnabled } from "@/lib/hooks";

const TEXT = "Solve. Revise. Repeat.";

/** Hero headline that types itself with a blinking cursor. */
export function TypingHeadline() {
  const motion = useMotionEnabled();
  const [n, setN] = useState(0);

  useEffect(() => {
    if (!motion || n >= TEXT.length) return;
    const t = setTimeout(() => setN((x) => x + 1), n === 0 ? 400 : 70);
    return () => clearTimeout(t);
  }, [n, motion]);

  const shown = motion ? n : TEXT.length;

  return (
    <h2 className="font-display text-5xl font-extrabold sm:text-6xl md:text-7xl" aria-label={TEXT}>
      <span>{TEXT.slice(0, shown)}</span>
      <span aria-hidden className="ml-1 inline-block h-[0.9em] w-[0.08em] min-w-1 translate-y-[0.1em] animate-blink bg-foreground/80" />
    </h2>
  );
}
