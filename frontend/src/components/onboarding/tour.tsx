"use client";

/**
 * First-run welcome + guided tour. Nothing speaks or plays until the person chooses to.
 * Keyboard: → / Enter next, ← back, Esc skip.
 */
import { ArrowLeft, ArrowRight, Compass, Volume2, VolumeX, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/lib/auth";
import { chime, confetti, tourStep } from "@/lib/feedback";
import { GUIDE, guideFor, TOUR_VERSION } from "@/lib/guide";
import { useStoredFlag } from "@/lib/hooks";
import type { UserSettings } from "@/lib/types";
import { cn } from "@/lib/utils";
import { speak, stopSpeaking } from "@/lib/voice";

type Ctx = { start: () => void; explainPage: () => void };
const TourContext = createContext<Ctx>({ start: () => {}, explainPage: () => {} });
export const useTour = () => useContext(TourContext);

type Rect = { top: number; left: number; width: number; height: number };
type Stage = "idle" | "welcome" | "touring" | "page";

function Welcome({ onStart, onSkip }: { onStart: () => void; onSkip: () => void }) {
  const { user, updateSettings } = useAuth();
  if (!user) return null;
  const s = user.settings;
  const set = (patch: Partial<UserSettings>) => updateSettings(patch).catch(() => {});
  const goals = [1, 3, 5];

  return (
    <motion.div className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div role="dialog" aria-modal="true" aria-labelledby="welcome-title" initial={{ opacity: 0, y: 24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 26 }} className="glass-strong w-full max-w-lg rounded-3xl p-6 sm:p-8">
        <span className="grid size-14 place-items-center rounded-2xl bg-primary/20 text-primary">
          <Compass className="size-7" />
        </span>
        <h2 id="welcome-title" className="mt-4 text-3xl font-semibold tracking-tight">
          Welcome, <span className="text-gradient">{user.display_name || user.username}</span>.
        </h2>
        <p className="mt-2 text-muted-foreground">A two minute tour shows you where everything is. Set these up first; you can change them later.</p>

        <div className="mt-6 space-y-4">
          <div>
            <p className="mb-2 text-sm font-medium">Daily goal</p>
            <div className="grid grid-cols-3 gap-2">
              {goals.map((g) => (
                <button key={g} aria-pressed={s.daily_goal === g} onClick={() => set({ daily_goal: g })} className={cn("rounded-2xl border px-3 py-2.5 text-sm transition-all", s.daily_goal === g ? "border-primary bg-primary/15" : "border-[var(--glass-border)] text-muted-foreground hover:text-foreground")}>
                  <span className="block font-mono text-xl font-semibold">{g}</span>
                  {g === 1 ? "Steady" : g === 3 ? "Serious" : "Intense"}
                </button>
              ))}
            </div>
          </div>
          <label className="flex items-center justify-between gap-4">
            <span>
              <span className="block text-sm font-medium">Sound effects</span>
              <span className="block text-xs text-muted-foreground">Soft clicks and a chime when you solve.</span>
            </span>
            <Switch checked={s.sound} onCheckedChange={(v) => set({ sound: v })} aria-label="Sound effects" />
          </label>
          <label className="flex items-center justify-between gap-4">
            <span>
              <span className="block text-sm font-medium">Read the tour aloud</span>
              <span className="block text-xs text-muted-foreground">A clear English voice narrates each step.</span>
            </span>
            <Switch
              checked={!!s.narration}
              onCheckedChange={(v) => {
                set({ narration: v });
                if (v) speak("Great. I will guide you through Grindset.");
                else stopSpeaking();
              }}
              aria-label="Read the tour aloud"
            />
          </label>
        </div>

        <div className="mt-7 flex flex-wrap items-center gap-2">
          <Button size="lg" onClick={onStart} autoFocus>
            Show me around <ArrowRight />
          </Button>
          <Button variant="ghost" onClick={onSkip}>
            Skip for now
          </Button>
        </div>
      </motion.div>
    </motion.div>
  );
}

/** The card + highlight for one step. */
function Step({ index, single, onBack, onNext, onClose }: { index: number; single: boolean; onBack: () => void; onNext: () => void; onClose: () => void }) {
  const { user, updateSettings } = useAuth();
  const step = GUIDE[index];
  const [rect, setRect] = useState<Rect | null>(null);
  const narrate = !!user?.settings.narration;
  const last = single || index === GUIDE.length - 1;
  const text = `${step.title}. ${step.text}`;

  // The page may still be arriving, so look for the target a few times and follow resizes.
  useEffect(() => {
    const measure = () => {
      const el = step.target ? document.querySelector<HTMLElement>(step.target) : null;
      const r = el?.getBoundingClientRect();
      setRect(r && r.width > 0 && r.right > 0 && r.left < window.innerWidth ? { top: r.top, left: r.left, width: r.width, height: r.height } : null);
    };
    const timers = [0, 250, 700, 1400].map((ms) => setTimeout(measure, ms));
    window.addEventListener("resize", measure);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener("resize", measure);
    };
  }, [step.target]);

  useEffect(() => {
    if (narrate) speak(text);
    return stopSpeaking;
  }, [narrate, text]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = e.key === "Escape" ? onClose : e.key === "ArrowRight" ? onNext : e.key === "ArrowLeft" ? onBack : null;
      if (!action) return;
      // Captured first: the code editor on the page behind would otherwise swallow these keys.
      e.preventDefault();
      e.stopPropagation();
      action();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onBack, onNext, onClose]);

  // Card sits beside the highlighted item when there's room, otherwise at the bottom.
  const width = typeof window === "undefined" ? 1200 : window.innerWidth;
  const beside = rect && width >= 900 && rect.left < width / 2 && rect.height < 80;
  const below = rect && width >= 900 && !beside;
  const style: React.CSSProperties = beside
    ? { left: rect.left + rect.width + 20, top: Math.min(Math.max(rect.top - 24, 16), window.innerHeight - 300), width: 380 }
    : below
      ? { left: Math.min(Math.max(rect.left + rect.width / 2 - 190, 16), width - 396), top: rect.top + rect.height + 18, width: 380 }
      : { left: 12, right: 12, bottom: 12, marginInline: "auto", maxWidth: 440 };

  return (
    <div className="pointer-events-none fixed inset-0 z-[60]">
      {/* Catches stray clicks so the app isn't changed mid-tour. */}
      <div className="pointer-events-auto absolute inset-0" aria-hidden />
      {rect ? (
        <motion.div
          aria-hidden
          className="absolute rounded-2xl border-2 border-primary"
          initial={false}
          animate={{ top: rect.top - 6, left: rect.left - 6, width: rect.width + 12, height: rect.height + 12 }}
          transition={{ type: "spring", stiffness: 260, damping: 28 }}
          style={{ boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.45), 0 0 30px var(--primary)" }}
        />
      ) : (
        <div className="absolute inset-0 bg-black/45" aria-hidden />
      )}
      <AnimatePresence mode="wait">
        <motion.div
          key={step.id}
          role="dialog"
          aria-labelledby="tour-title"
          aria-describedby="tour-text"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2 }}
          className="glass-strong pointer-events-auto absolute rounded-3xl p-5"
          style={style}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-muted-foreground">{single ? "page guide" : `step ${index + 1} of ${GUIDE.length}`}</span>
            <span className="flex items-center gap-1">
              <button
                onClick={() => {
                  if (narrate) stopSpeaking();
                  void updateSettings({ narration: !narrate }).catch(() => {});
                }}
                className="rounded-full p-1.5 text-muted-foreground hover:bg-foreground/[0.08] hover:text-foreground"
                aria-label={narrate ? "Turn narration off" : "Read aloud"}
                title={narrate ? "Turn narration off" : "Read aloud"}
              >
                {narrate ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
              </button>
              <button onClick={onClose} className="rounded-full p-1.5 text-muted-foreground hover:bg-foreground/[0.08] hover:text-foreground" aria-label={single ? "Close" : "Skip tour"}>
                <X className="size-4" />
              </button>
            </span>
          </div>
          <h3 id="tour-title" className="mt-2 text-xl font-semibold tracking-tight">
            {step.title}
          </h3>
          <p id="tour-text" className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            {step.text}
          </p>
          {!single && (
            <div className="mt-4 h-1 overflow-hidden rounded-full bg-foreground/10">
              <motion.div className="h-full rounded-full bg-primary" animate={{ width: `${((index + 1) / GUIDE.length) * 100}%` }} />
            </div>
          )}
          <div className="mt-4 flex items-center gap-2">
            {!single && index > 0 && (
              <Button variant="ghost" size="sm" onClick={onBack}>
                <ArrowLeft /> Back
              </Button>
            )}
            <Button size="sm" className="ml-auto" onClick={onNext} autoFocus>
              {single ? "Got it" : last ? "Finish" : "Next"} {!last && <ArrowRight />}
            </Button>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export function TourProvider({ children }: { children: React.ReactNode }) {
  const { user, updateSettings } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [booted] = useStoredFlag("grindset:booted", "session");
  const [stage, setStage] = useState<Stage>("idle");
  const [index, setIndex] = useState(0);
  const [offered, setOffered] = useState<string | null>(null);

  // Offer it once to anyone who hasn't seen this version.
  if (user && booted && offered !== user.id) {
    setOffered(user.id);
    if ((user.settings.tour_version ?? 0) < TOUR_VERSION) setStage("welcome");
  }

  const done = useCallback(() => {
    stopSpeaking();
    setStage("idle");
    void updateSettings({ tour_version: TOUR_VERSION }).catch(() => {});
  }, [updateSettings]);

  const go = useCallback(
    (i: number) => {
      setIndex(i);
      setStage("touring");
      tourStep(user?.settings);
      if (GUIDE[i].href !== pathname) router.push(GUIDE[i].href);
    },
    [router, pathname, user?.settings],
  );

  const next = useCallback(() => {
    if (stage === "page") return setStage("idle");
    if (index < GUIDE.length - 1) return go(index + 1);
    chime(user?.settings);
    void confetti(undefined, true);
    done();
    router.push("/dashboard");
  }, [stage, index, go, done, router, user?.settings]);

  const back = useCallback(() => {
    if (stage === "touring" && index > 0) go(index - 1);
  }, [stage, index, go]);

  const close = useCallback(() => {
    if (stage === "page") {
      stopSpeaking();
      setStage("idle");
    } else done();
  }, [stage, done]);

  const start = useCallback(() => {
    setIndex(0);
    setStage("welcome");
  }, []);

  const explainPage = useCallback(() => {
    const entry = guideFor(pathname);
    if (!entry) return start();
    setIndex(GUIDE.indexOf(entry));
    setStage("page");
  }, [pathname, start]);

  return (
    <TourContext.Provider value={{ start, explainPage }}>
      {children}
      <AnimatePresence>{stage === "welcome" && <Welcome key="welcome" onStart={() => go(0)} onSkip={done} />}</AnimatePresence>
      {(stage === "touring" || stage === "page") && <Step index={index} single={stage === "page"} onBack={back} onNext={next} onClose={close} />}
    </TourContext.Provider>
  );
}
