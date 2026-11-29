"use client";

/** The welcoming half of the sign-in screens (large screens only; small ones get the card's own text). */
import { Brain, Check, Flame, Headphones, Layers, Users } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";

const COPY: Record<string, { title: string; accent: string; text: string }> = {
  "/login": { title: "Good to see you", accent: "again.", text: "Your streak, your notes and your revision queue are exactly where you left them." },
  "/signup": { title: "Welcome to", accent: "Grindset.", text: "One place to practise data structures and algorithms, and to make sure you remember what you solve." },
  "/verify": { title: "Almost", accent: "there.", text: "One quick code from your inbox and your account is ready." },
  "/forgot-password": { title: "No stress.", accent: "We've got you.", text: "Reset your password with a code sent to your email." },
};

const PERKS = [
  { icon: Layers, title: "Every topic, every platform", text: "Ladders from easy to hard." },
  { icon: Brain, title: "Revision that finds you", text: "Old problems return before you forget them." },
  { icon: Users, title: "Solve with friends", text: "Focus rooms, live code and duels." },
  { icon: Headphones, title: "Built for focus", text: "Full screen editor and calm music." },
];

const MOMENTS = [
  { icon: Check, tone: "text-string bg-string/15", title: "Accepted", text: "Two Sum · back for revision tomorrow" },
  { icon: Flame, tone: "text-number bg-number/15", title: "7 day streak", text: "You earned a streak freeze" },
  { icon: Brain, tone: "text-keyword bg-keyword/15", title: "Revise 2", text: "Coin Change and Word Ladder are waiting" },
];

function Moments() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % MOMENTS.length), 3200);
    return () => clearInterval(t);
  }, []);
  const m = MOMENTS[i];
  return (
    <div className="h-20" aria-hidden>
      <AnimatePresence mode="wait">
        <motion.div key={i} initial={{ opacity: 0, y: 18, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -14 }} transition={{ type: "spring", stiffness: 260, damping: 24 }} className="glass-strong flex w-fit max-w-full items-center gap-3 rounded-2xl px-5 py-3.5">
          <span className={`grid size-10 place-items-center rounded-full ${m.tone}`}>
            <m.icon className="size-5" />
          </span>
          <span>
            <span className="block text-sm font-semibold">{m.title}</span>
            <span className="block text-xs text-muted-foreground">{m.text}</span>
          </span>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export function WelcomePanel({ path }: { path: string }) {
  const copy = COPY[path] ?? COPY["/signup"];
  return (
    <aside className="relative hidden overflow-hidden border-r lg:flex lg:flex-col lg:justify-center lg:px-14 xl:px-20">
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(70%_60%_at_10%_10%,color-mix(in_oklab,var(--primary)_28%,transparent),transparent),radial-gradient(60%_50%_at_90%_100%,color-mix(in_oklab,var(--syntax-string)_18%,transparent),transparent)]" />
      <div className="relative max-w-xl">
        <motion.div key={path} initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.08 } } }}>
          {[
            <p key="k" className="font-mono text-xs text-comment">{"// solve. revise. repeat."}</p>,
            <h2 key="h" className="mt-3 text-5xl font-semibold leading-[1.08] tracking-tight xl:text-6xl">
              {copy.title} <span className="text-gradient">{copy.accent}</span>
            </h2>,
            <p key="p" className="mt-5 max-w-md text-lg text-muted-foreground">{copy.text}</p>,
          ].map((el, i) => (
            <motion.div key={i} variants={{ hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0 } }}>
              {el}
            </motion.div>
          ))}
          <ul className="mt-10 grid gap-4 sm:grid-cols-2">
            {PERKS.map((perk) => (
              <motion.li key={perk.title} variants={{ hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0 } }} className="flex gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
                  <perk.icon className="size-5" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">{perk.title}</span>
                  <span className="block text-xs text-muted-foreground">{perk.text}</span>
                </span>
              </motion.li>
            ))}
          </ul>
        </motion.div>
        <div className="mt-10">
          <Moments />
        </div>
      </div>
    </aside>
  );
}
