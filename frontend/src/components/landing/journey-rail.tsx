"use client";

/**
 * The scroll as a train ride: a vertical metro line on the left edge (wide screens) that
 * fills as you scroll, with a station for each section. Stations light up when reached,
 * and the current one shows its name. Clicking a station rides there.
 */
import { motion, useMotionValueEvent, useScroll, useSpring } from "motion/react";
import { useEffect, useState } from "react";

export type Stop = { id: string; label: string; color: string };

export function JourneyRail({ stops, onGo, motionOn }: { stops: Stop[]; onGo: (id: string) => void; motionOn: boolean }) {
  const { scrollYProgress } = useScroll();
  const fill = useSpring(scrollYProgress, { stiffness: 140, damping: 26, mass: 0.4 });
  // where each section sits along the page, 0..1
  const [marks, setMarks] = useState<number[]>([]);
  const [progress, setProgress] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", setProgress);

  useEffect(() => {
    const measure = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setMarks(
        stops.map((s) => {
          const el = document.getElementById(s.id);
          if (!el || max <= 0) return 0;
          return Math.min(1, Math.max(0, (el.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.45) / max));
        }),
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    return () => ro.disconnect();
  }, [stops]);

  if (!marks.length) return null;
  const current = marks.reduce((acc, m, i) => (progress >= m - 0.002 ? i : acc), -1);
  const color = current >= 0 ? stops[current].color : "var(--line-blue)";

  return (
    <nav aria-label="Page sections" className="pointer-events-none fixed bottom-[12vh] left-6 top-[18vh] z-20 hidden w-6 xl:block 2xl:w-40">
      <div className="absolute bottom-0 left-[9px] top-0 w-[4px] rounded-full bg-foreground/10" />
      <motion.div
        className="absolute left-[9px] top-0 w-[4px] origin-top rounded-full"
        style={{ height: "100%", scaleY: motionOn ? fill : scrollYProgress, background: color, transition: "background-color 0.4s" }}
      />
      {stops.map((s, i) => {
        const reached = i <= current;
        const here = i === current;
        return (
          <button
            key={s.id}
            onClick={() => onGo(s.id)}
            className="pointer-events-auto absolute left-0 flex -translate-y-1/2 items-center gap-3 text-left"
            style={{ top: `${marks[i] * 100}%` }}
            aria-current={here ? "location" : undefined}
          >
            <motion.span
              className="block rounded-full"
              animate={{ scale: here ? 1.15 : 1 }}
              style={{
                width: 22,
                height: 22,
                background: "var(--background)",
                border: `4px solid ${reached ? s.color : "color-mix(in oklab, var(--foreground) 22%, transparent)"}`,
                transition: "border-color 0.3s",
              }}
            />
            <motion.span
              className="hidden whitespace-nowrap text-sm font-semibold 2xl:block"
              initial={false}
              animate={{ opacity: here ? 1 : 0, x: here ? 0 : -6 }}
              transition={{ duration: 0.3 }}
            >
              {s.label}
            </motion.span>
          </button>
        );
      })}
    </nav>
  );
}
