"use client";

/**
 * Says what the app is doing while it waits (spec §6): nothing under 350 ms, then a progress line with a
 * message that fits the page, then reassurance if it's slow.
 */
import { AnimatePresence, motion } from "motion/react";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { pendingRequests, subscribePending } from "@/lib/api";

const MESSAGES: [string, string][] = [
  ["/dashboard", "Loading your dashboard"],
  ["/topics", "Building the topic ladder"],
  ["/problems", "Fetching problems"],
  ["/revise", "Preparing your revision queue"],
  ["/editor", "Setting up the editor"],
  ["/notes", "Opening your notes"],
  ["/practice", "Setting up practice"],
  ["/companies", "Calculating your readiness"],
  ["/leagues", "Counting your XP"],
  ["/analytics", "Crunching your numbers"],
  ["/contests", "Checking the contest calendar"],
  ["/library", "Opening the library"],
  ["/settings", "Loading your settings"],
];

export function ActivityIndicator() {
  const pathname = usePathname();
  const pending = useSyncExternalStore(subscribePending, pendingRequests, () => 0);
  const busy = pending > 0;
  const [phase, setPhase] = useState<"none" | "short" | "long" | "verylong">("none");
  const [was, setWas] = useState(busy);
  if (busy !== was) {
    setWas(busy);
    setPhase("none");
  }
  useEffect(() => {
    if (!busy) return;
    const timers = [setTimeout(() => setPhase("short"), 350), setTimeout(() => setPhase("long"), 2500), setTimeout(() => setPhase("verylong"), 8000)];
    return () => timers.forEach(clearTimeout);
  }, [busy]);

  const base = MESSAGES.find(([p]) => pathname.startsWith(p))?.[1] ?? "Working";
  const message = phase === "verylong" ? "Still working. The server or code runner is slow right now" : phase === "long" ? `${base}, almost there` : base;
  const show = busy && phase !== "none";

  return (
    <AnimatePresence>
      {show && (
        <motion.div key="activity" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="pointer-events-none fixed inset-x-0 top-0 z-[70] print:hidden">
          <div className="h-0.5 overflow-hidden">
            <motion.div className="h-full w-1/3 bg-gradient-to-r from-transparent via-primary to-transparent" animate={{ x: ["-100%", "320%"] }} transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }} />
          </div>
          <motion.p role="status" initial={{ y: -8 }} animate={{ y: 0 }} className="glass-strong mx-auto mt-2 w-fit max-w-[90vw] rounded-full px-4 py-1.5 font-mono text-xs">
            <span className="text-function">&gt;</span> {message}
            <span className="ml-0.5 inline-block h-3 w-1.5 translate-y-0.5 animate-blink bg-foreground/70" />
          </motion.p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
