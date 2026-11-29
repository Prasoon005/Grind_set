"use client";

import { Mic } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useAddProblem } from "@/components/problems/add-problem";
import { useAuth } from "@/lib/auth";
import { useTimer } from "@/lib/tracking";
import type { TopicNode } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";
import { speak, useSpeechRecognition } from "@/lib/voice";
import { useToggleTheme } from "./theme-toggle";

const PAGES: Record<string, string> = {
  dashboard: "/dashboard",
  home: "/dashboard",
  topics: "/topics",
  problems: "/problems",
  editor: "/editor",
  notes: "/notes",
  revise: "/revise",
  practice: "/practice",
  companies: "/companies",
  leagues: "/leagues",
  analytics: "/analytics",
  contests: "/contests",
  sql: "/library?tab=sql",
  gate: "/library?tab=gate",
  duel: "/leagues?tab=duels",
  contest: "/practice?tool=contest",
  interview: "/practice?tool=interview",
  mistakes: "/notes",
  settings: "/settings",
};
const NUM: Record<string, string> = { one: "1", two: "2", to: "2", too: "2", three: "3", four: "4", five: "5", do: "2", ek: "1", teen: "3" };

/**
 * Voice commands (spec §5): "revise two", "start timer", "stop timer", "open graphs",
 * "open notes", "add question", "dark mode", "start focus". Hinglish openers ("kholo") work too.
 */
export function VoiceCommand() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { user } = useAuth();
  const { start: startTimer, stop: stopTimer, timer } = useTimer();
  const addProblem = useAddProblem();
  const toggleTheme = useToggleTheme();
  const { data: topics } = useApi<TopicNode[]>("/topics");
  const [heard, setHeard] = useState("");

  const say = useCallback((text: string) => speak(text, { enabled: user?.settings.sound !== false, volume: user?.settings.volume }), [user?.settings.sound, user?.settings.volume]);

  const handle = useCallback(
    (raw: string) => {
      const text = raw.toLowerCase().replace(/[.,!?]/g, "").trim();
      const words = text.split(/\s+/).map((w) => NUM[w] ?? w);
      const t = words.join(" ");
      setHeard(raw);

      if (/\brevise\b|\brevision\b/.test(t)) {
        // "revise two" deals two problems; plain "revision" opens the hub.
        const deal = /\b2\b/.test(t);
        say(deal ? "Dealing two problems" : "Opening revision");
        router.push(deal ? "/revise?mode=revise2" : "/revise");
        return;
      }
      if (/\b(start|shuru)\b.*\btimer\b|\btimer\b.*\b(start|shuru|chalu)\b/.test(t)) {
        const pid = pathname === "/editor" ? params.get("problem") : null;
        if (pid) {
          void startTimer(pid);
          say("Timer started");
        } else say("Open a problem in the editor first, then say start timer.");
        return;
      }
      if (/\b(stop|band)\b.*\btimer\b|\btimer\b.*\b(stop|band)\b/.test(t)) {
        if (timer) {
          void stopTimer();
          say("Timer stopped");
        } else say("No timer is running.");
        return;
      }
      if (/\b(start|begin)\b.*\bfocus\b|\bfocus mode\b/.test(t)) {
        router.push(`/editor?${params.get("problem") ? `problem=${params.get("problem")}&` : ""}focus=1`);
        say("Focus mode");
        return;
      }
      if (/\badd\b.*\b(question|problem)\b/.test(t)) {
        addProblem.open();
        say("Paste the problem link");
        return;
      }
      if (/\b(dark|light)\b.*\b(mode|theme)\b|\btoggle theme\b/.test(t)) {
        toggleTheme();
        return;
      }
      const target = t.replace(/^(open|go to|show|kholo|dikhao)\s+/, "").replace(/\s+(kholo|dikhao|open)$/, "").trim();
      if (PAGES[target]) {
        router.push(PAGES[target]);
        say(`Opening ${target}`);
        return;
      }
      const all = (topics ?? []).flatMap((x) => [x, ...x.children]);
      const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
      const hit =
        all.find((x) => norm(x.name) === target || x.slug.replaceAll("-", " ") === target) ??
        all.find((x) => target.length >= 3 && (norm(x.name).includes(target) || target.includes(x.slug.replaceAll("-", " ")) || target.includes(norm(x.name).split(" ")[0])));
      if (hit) {
        router.push(`/topics/${hit.slug}`);
        say(`Opening ${hit.name}`);
        return;
      }
      toast(`Didn't catch a command in "${raw}"`, { description: 'Try "open graphs", "start timer", "add question", "revise two".' });
    },
    [router, pathname, params, startTimer, stopTimer, timer, addProblem, toggleTheme, topics, say],
  );

  const speech = useSpeechRecognition({ lang: "en-IN", continuous: false, onFinal: handle });

  if (!speech.supported) return null;

  return (
    <div className="relative">
      <button
        onClick={() => {
          if (speech.listening) speech.stop();
          else {
            setHeard("");
            speech.start();
          }
        }}
        className={cn(
          "relative grid size-9 place-items-center rounded-full transition-colors",
          speech.listening ? "bg-destructive/15 text-destructive" : "text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground",
        )}
        aria-label={speech.listening ? "Stop listening" : "Voice command"}
        title='Voice command: "open graphs", "start timer", "add question"'
      >
        {speech.listening && <motion.span className="absolute inset-0 rounded-full border border-destructive/50" animate={{ scale: [1, 1.35], opacity: [0.8, 0] }} transition={{ duration: 1.1, repeat: Infinity }} />}
        <Mic className="size-4" />
      </button>
      <AnimatePresence>
        {(speech.listening || heard) && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            onAnimationComplete={() => !speech.listening && heard && setTimeout(() => setHeard(""), 2500)}
            className="glass-strong absolute right-0 top-11 z-40 w-64 rounded-2xl px-4 py-3 font-mono text-xs"
          >
            {speech.listening && !speech.interim && !heard ? (
              <span className="text-muted-foreground">listening... try &quot;open graphs&quot;</span>
            ) : (
              <span>
                <span className="text-function">&gt;</span> {speech.interim || heard}
              </span>
            )}
            {speech.error && <p className="mt-1 text-destructive">{speech.error}</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
