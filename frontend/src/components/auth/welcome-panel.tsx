"use client";

/** The welcoming half of the sign-in screens (large screens only): the Grindset network as a night map. */
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { Station } from "@/components/ui/metro";
import { useMotionEnabled } from "@/lib/hooks";

const COPY: Record<string, { title: string; text: string }> = {
  "/login": { title: "Good to see you again.", text: "Your streak, your notes and your revision queue are exactly where you left them." },
  "/signup": { title: "Welcome to Grindset.", text: "One place to practise data structures and algorithms, and to make sure you remember what you solve." },
  "/verify": { title: "Almost there.", text: "One quick code from your inbox and your account is ready." },
  "/forgot-password": { title: "No stress.", text: "Reset your password with a code sent to your email." },
};

type Stop = { x: number; y: number; label: string; anchor?: "start" | "end" | "middle"; dx?: number; dy?: number };
const NETWORK: { name: string; color: string; d: string; stops: Stop[] }[] = [
  {
    name: "Arrays",
    color: "var(--line-blue)",
    d: "M24 150 H536",
    stops: [
      { x: 56, y: 150, label: "Two Sum", dy: -14, anchor: "middle" },
      { x: 380, y: 150, label: "Trapping Rain Water", dy: -14, anchor: "middle" },
      { x: 504, y: 150, label: "3Sum", dy: -14, anchor: "middle" },
    ],
  },
  {
    name: "Dynamic programming",
    color: "var(--line-violet)",
    d: "M24 310 H110 L270 150 L380 40 H536",
    stops: [
      { x: 56, y: 310, label: "Climbing Stairs", dy: 22, anchor: "start", dx: -16 },
      { x: 190, y: 230, label: "House Robber", dx: 14 },
      { x: 330, y: 90, label: "Coin Change", dx: 14 },
      { x: 480, y: 40, label: "Edit Distance", dy: -14, anchor: "middle" },
    ],
  },
  {
    name: "Graphs",
    color: "var(--line-red)",
    d: "M270 14 V150 L400 280 H536",
    stops: [
      { x: 270, y: 56, label: "Number of Islands", dx: -14, anchor: "end" },
      { x: 340, y: 220, label: "Course Schedule", dx: 14 },
      { x: 490, y: 280, label: "Network Delay", dy: 22, anchor: "middle" },
    ],
  },
  {
    name: "Trees",
    color: "var(--line-green)",
    d: "M40 30 L160 150 V326",
    stops: [
      { x: 90, y: 80, label: "Max Depth", dx: 14 },
      { x: 160, y: 296, label: "Lowest Common Ancestor", dx: 14 },
    ],
  },
];

function Network() {
  const motionOn = useMotionEnabled();
  return (
    <svg viewBox="0 0 560 340" className="h-auto w-full" role="img" aria-label="Topics drawn as metro lines, with problems as stations">
      {NETWORK.map((l, i) => (
        <motion.path
          key={l.name}
          d={l.d}
          fill="none"
          stroke={l.color}
          strokeWidth={9}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={motionOn ? { pathLength: 0 } : false}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.1, delay: 0.15 + i * 0.18, ease: [0.22, 1, 0.36, 1] }}
        />
      ))}
      <motion.g initial={motionOn ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ delay: 1.1, duration: 0.5 }}>
        {NETWORK.flatMap((l) =>
          l.stops.map((s) => (
            <g key={l.name + s.label}>
              <circle cx={s.x} cy={s.y} r={6.5} fill="var(--background)" stroke={l.color} strokeWidth={3.5} />
              <text x={s.x + (s.dx ?? 0)} y={s.y + (s.dy ?? 4)} textAnchor={s.anchor ?? "start"} className="fill-[color-mix(in_oklab,var(--foreground)_80%,transparent)] text-[13px] font-medium">
                {s.label}
              </text>
            </g>
          )),
        )}
        {/* interchange: Arrays x Trees */}
        <rect x={150} y={140} width={20} height={20} rx={10} fill="var(--background)" stroke="var(--foreground)" strokeWidth={3.5} />
        {/* you are here: the big interchange */}
        <rect x={252} y={132} width={36} height={36} rx={18} fill="var(--background)" stroke="var(--foreground)" strokeWidth={4.5} />
        <text x={296} y={176} className="fill-foreground text-[13px] font-bold">
          Revise 2
        </text>
      </motion.g>
    </svg>
  );
}

const NEXT = [
  { line: "var(--line-violet)", what: "Coin Change", when: "back for revision on day 3" },
  { line: "var(--line-red)", what: "Course Schedule", when: "due today" },
  { line: "var(--line-blue)", what: "Two Sum", when: "mastered after day 21" },
];

/** A single departures-board row that cycles through upcoming stops. */
function NextStop() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % NEXT.length), 3400);
    return () => clearInterval(t);
  }, []);
  const n = NEXT[i];
  return (
    <div className="flex items-center gap-4 rounded-xl border border-white/10 bg-white/[0.03] px-5 py-3.5" aria-hidden>
      <span className="text-sm text-muted-foreground">Next stop</span>
      <AnimatePresence mode="wait">
        <motion.span
          key={i}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.3 }}
          className="flex min-w-0 items-center gap-2.5"
        >
          <Station state="visited" color={n.line} size={12} />
          <span className="truncate font-semibold">{n.what}</span>
          <span className="truncate text-sm text-muted-foreground">{n.when}</span>
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

export function WelcomePanel({ path }: { path: string }) {
  const copy = COPY[path] ?? COPY["/signup"];
  return (
    <aside className="dark relative hidden overflow-hidden bg-[#0f1217] text-foreground lg:flex lg:flex-col lg:justify-between lg:px-14 lg:py-12 xl:px-20">
      <div className="max-w-xl">
        <motion.h2
          key={path}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="font-display text-5xl font-extrabold leading-[1.02] xl:text-6xl"
        >
          {copy.title}
        </motion.h2>
        <p className="mt-5 max-w-md text-lg leading-relaxed text-muted-foreground">{copy.text}</p>
      </div>
      <div className="my-10 max-w-2xl">
        <Network />
        <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
          {NETWORK.map((l) => (
            <li key={l.name} className="flex items-center gap-2">
              <span className="h-1.5 w-5 rounded-full" style={{ background: l.color }} />
              {l.name}
            </li>
          ))}
        </ul>
      </div>
      <div className="max-w-xl">
        <NextStop />
      </div>
    </aside>
  );
}
