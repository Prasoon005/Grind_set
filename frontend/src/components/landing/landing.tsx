"use client";

import "lenis/dist/lenis.css";

import Lenis from "lenis";
import { ArrowRight, BarChart3, Bot, Brain, Building2, CalendarClock, Code2, Headphones, Layers, Lock, Maximize, NotebookPen, Square, Swords, Volume2 } from "lucide-react";
import { motion, useScroll, useTransform } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useFullscreen } from "@/components/layout/top-actions";
import { Button } from "@/components/ui/button";
import { SpotlightCard } from "@/components/ui/glass-card";
import { MagneticButton } from "@/components/ui/magnetic-button";
import { ambienceState, startAmbience, stopAmbience, subscribeAmbience } from "@/lib/ambience";
import { useAuth } from "@/lib/auth";
import { useMotionEnabled } from "@/lib/hooks";
import { speak, stopSpeaking } from "@/lib/voice";
import { cn } from "@/lib/utils";
import { GameDemo, HeroEditor, NotesDemo, ReviseDemo, SnippetDemo } from "./demos";
import { Reveal, Section, Window } from "./shared";
import { TypingHeadline } from "./typing-headline";

const NAV = [
  ["Features", "features"],
  ["Revision", "revision"],
  ["Together", "together"],
  ["Rewards", "rewards"],
] as const;

const PLATFORMS = ["LeetCode", "Codeforces", "CSES", "GeeksforGeeks", "Code360", "InterviewBit", "CodeChef", "HackerRank", "AtCoder"];

const FEATURES = [
  { icon: Layers, title: "Topic ladders", text: "Every pattern from easy to hard, with questions from many platforms in one place.", span: "md:col-span-3", color: "var(--syntax-function)" },
  { icon: Brain, title: "Revision engine", text: "Spaced repetition, bug hunt, fill in the blanks and pattern flash.", span: "md:col-span-3", color: "var(--syntax-keyword)" },
  { icon: Code2, title: "Built-in editor", text: "C++, Java and Python with snippets, sample tests and full screen focus.", span: "md:col-span-2", color: "var(--syntax-string)" },
  { icon: NotebookPen, title: "Smart notes", text: "Type or speak; get a clean note with the mistakes to avoid.", span: "md:col-span-2", color: "var(--syntax-number)" },
  { icon: Bot, title: "AI interviewer", text: "Approach first, follow-up questions, voice and a scorecard.", span: "md:col-span-2", color: "var(--destructive)" },
  { icon: Building2, title: "Company prep", text: "Readiness score and a day-by-day countdown plan.", span: "md:col-span-2", color: "var(--syntax-function)" },
  { icon: BarChart3, title: "Analytics", text: "Know your weak topics and what to practise next.", span: "md:col-span-2", color: "var(--syntax-keyword)" },
  { icon: CalendarClock, title: "Contest calendar", text: "Reminders before, upsolve list after.", span: "md:col-span-2", color: "var(--syntax-string)" },
];

const SPOKEN =
  "Welcome to Grindset. Pick a topic, solve problems from every major platform, and let the revision engine bring them back before you forget. When you sign up, I will walk you through every screen.";

function useSmoothScroll(enabled: boolean) {
  const lenis = useRef<Lenis | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const instance = new Lenis({ autoRaf: true, lerp: 0.11 });
    lenis.current = instance;
    return () => {
      instance.destroy();
      lenis.current = null;
    };
  }, [enabled]);
  return (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (lenis.current) lenis.current.scrollTo(el, { offset: -80 });
    else el.scrollIntoView();
  };
}

/** Problem names that fade away as you scroll: what forgetting looks like. */
function Forgetting() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 75%", "end 35%"] });
  const names = ["Two Sum", "LRU Cache", "Course Schedule", "Coin Change", "Trapping Rain Water", "Word Break", "Merge k Lists", "Top K Frequent", "Kth Smallest", "Rotting Oranges", "Edit Distance", "House Robber", "Jump Game", "Max Subarray", "Clone Graph", "Min Stack"];
  return (
    <div ref={ref} className="flex flex-wrap justify-center gap-3">
      {names.map((n, i) => (
        <Fading key={n} progress={scrollYProgress} index={i} total={names.length}>
          {n}
        </Fading>
      ))}
    </div>
  );
}

function Fading({ progress, index, total, children }: { progress: ReturnType<typeof useScroll>["scrollYProgress"]; index: number; total: number; children: React.ReactNode }) {
  const order = (index * 7) % total; // scattered, not left to right
  const keep = order >= total - 2; // a couple survive
  const start = (order / total) * 0.8;
  const opacity = useTransform(progress, [start, start + 0.2], [1, keep ? 1 : 0.08]);
  const blur = useTransform(progress, [start, start + 0.2], ["blur(0px)", keep ? "blur(0px)" : "blur(4px)"]);
  return (
    <motion.span style={{ opacity, filter: blur }} className="glass rounded-full px-4 py-2 font-mono text-sm">
      {children}
    </motion.span>
  );
}

function ListenButton() {
  const [talking, setTalking] = useState(false);
  useEffect(() => stopSpeaking, []);
  return (
    <Button
      variant="ghost"
      size="lg"
      onClick={() => {
        if (talking) {
          stopSpeaking();
          setTalking(false);
          return;
        }
        speak(SPOKEN);
        setTalking(true);
        const check = setInterval(() => {
          if (!window.speechSynthesis.speaking) {
            clearInterval(check);
            setTalking(false);
          }
        }, 500);
      }}
    >
      {talking ? <Square /> : <Volume2 />} {talking ? "Stop" : "Hear what it does"}
    </Button>
  );
}

function MusicDemo() {
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const off = subscribeAmbience(() => setPlaying(ambienceState().playing));
    return () => {
      off();
      stopAmbience();
    };
  }, []);
  return (
    <Button variant="glass" onClick={() => (playing ? stopAmbience() : startAmbience())}>
      {playing ? <Square /> : <Headphones />} {playing ? "Stop the music" : "Try the focus music"}
    </Button>
  );
}

export function Landing() {
  const { status } = useAuth();
  const motionOn = useMotionEnabled();
  const scrollTo = useSmoothScroll(motionOn);
  const { active: full, toggle: toggleFull } = useFullscreen();
  const { scrollYProgress } = useScroll();
  const signedIn = status === "authenticated";
  const cta = signedIn ? { href: "/dashboard", label: "Open your dashboard" } : { href: "/signup", label: "Start practising" };

  return (
    <main className="relative">
      <motion.div aria-hidden className="fixed inset-x-0 top-0 z-40 h-0.5 origin-left bg-gradient-to-r from-function via-keyword to-string" style={{ scaleX: scrollYProgress }} />

      <header className="sticky top-3 z-30 mx-auto w-[calc(100%-1.5rem)] max-w-6xl">
        <div className="glass flex items-center gap-2 rounded-full py-2 pl-4 pr-2">
          <Link href="/" className="mr-auto flex items-center gap-2 font-mono font-semibold">
            <span className="grid size-8 place-items-center rounded-lg bg-primary/15 text-primary">&gt;_</span>
            grindset
          </Link>
          <nav className="hidden items-center md:flex" aria-label="Sections">
            {NAV.map(([label, id]) => (
              <button key={id} onClick={() => scrollTo(id)} className="rounded-full px-3.5 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
                {label}
              </button>
            ))}
          </nav>
          <Button variant="ghost" size="icon" onClick={toggleFull} aria-label={full ? "Exit full screen" : "Full screen"} title="Full screen" className="hidden sm:inline-flex">
            <Maximize />
          </Button>
          {!signedIn && (
            <Button asChild variant="ghost" size="sm">
              <Link href="/login">Log in</Link>
            </Button>
          )}
          <Button asChild size="sm">
            <Link href={cta.href}>{signedIn ? "Dashboard" : "Sign up"}</Link>
          </Button>
        </div>
      </header>

      {/* hero */}
      <section className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-14 px-6 pb-20 pt-16 lg:min-h-[86dvh] lg:grid-cols-[1.1fr_0.9fr] lg:pt-6">
        <div className="text-center lg:text-left">
          <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="glass mx-auto mb-6 w-fit rounded-full px-4 py-1.5 font-mono text-xs text-muted-foreground lg:mx-0">
            <span className="text-string">●</span> DSA practice and revision, in one place
          </motion.p>
          <div className="lg:[&_h1]:text-6xl">
            <TypingHeadline />
          </div>
          <p className="mx-auto mt-6 max-w-xl text-balance text-lg text-muted-foreground lg:mx-0">
            Practise questions from every major platform, track what you solve, and revise it until it sticks.
            <span className="mt-1 block font-medium text-foreground">Revise smarter. Not harder.</span>
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
            <MagneticButton asChild size="lg">
              <Link href={cta.href}>
                {cta.label} <ArrowRight />
              </Link>
            </MagneticButton>
            <ListenButton />
          </div>
        </div>
        <HeroEditor />
      </section>

      {/* platforms */}
      <div className="overflow-hidden border-y py-5" aria-label="Supported platforms">
        <motion.div className="flex w-max gap-12 font-mono text-lg text-muted-foreground" animate={motionOn ? { x: ["0%", "-50%"] } : undefined} transition={{ duration: 32, repeat: Infinity, ease: "linear" }}>
          {[...PLATFORMS, ...PLATFORMS].map((p, i) => (
            <span key={i} aria-hidden={i >= PLATFORMS.length}>
              {p}
            </span>
          ))}
        </motion.div>
      </div>

      <Section eyebrow="the problem" title={<>Solved 300 problems. Remember <span className="text-gradient">thirty?</span></>} lead="Solving once feels like progress. A few weeks later the idea is gone.">
        <Forgetting />
      </Section>

      <Section id="features" eyebrow="everything you need" title={<>One home for your <span className="text-gradient">whole preparation.</span></>}>
        <div className="grid gap-4 md:grid-cols-6">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} className={f.span} delay={(i % 3) * 0.08}>
              <SpotlightCard className="group h-full p-6">
                <f.icon className="size-7 transition-transform duration-500 ease-apple group-hover:-rotate-6 group-hover:scale-125" style={{ color: f.color }} />
                <h3 className="mt-4 text-lg font-semibold tracking-tight">{f.title}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground">{f.text}</p>
              </SpotlightCard>
            </Reveal>
          ))}
        </div>
      </Section>

      <Section id="revision" eyebrow="revision first" title={<>The app remembers <span className="text-gradient">what you are forgetting.</span></>} lead="One button deals two old problems, leaning towards the shaky ones. They return after 1, 3, 7 and 21 days.">
        <ReviseDemo />
      </Section>

      <Section eyebrow="notes that stick" title="Scribble it. Get it structured." lead="Write or say a rough note; it becomes a clean one with the clue, the approach and the traps.">
        <NotesDemo />
      </Section>

      <Section eyebrow="the editor" title="Type less. Think more." lead="Short snippets expand into the code you would otherwise retype every time.">
        <div className="mx-auto max-w-3xl">
          <SnippetDemo />
        </div>
      </Section>

      <Section id="together" eyebrow="focus rooms" title={<>Study with friends, <span className="text-gradient">without spoilers.</span></>} lead="Invite friends into a room with calm music, a shared timer and a private chat.">
        <div className="grid items-center gap-6 md:grid-cols-2">
          <Reveal>
            <Window title="focus room: graphs before dinner">
              <div className="space-y-3 p-6 text-sm">
                {[
                  ["You", "Coding", "text-keyword"],
                  ["Friend 1", "Solved", "text-string"],
                  ["Friend 2", "Stuck", "text-destructive"],
                ].map(([name, state, color], i) => (
                  <motion.div key={name} initial={{ opacity: 0, x: -14 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: 0.2 + i * 0.15 }} className="flex items-center gap-3 rounded-2xl bg-foreground/[0.05] px-4 py-2.5">
                    <span className="size-2 rounded-full bg-string" />
                    <span className="mr-auto">{name}</span>
                    <span className={cn("font-mono text-xs", color)}>{state}</span>
                  </motion.div>
                ))}
                <p className="text-center font-mono text-4xl font-semibold">18:42</p>
              </div>
            </Window>
          </Reveal>
          <Reveal delay={0.1} className="space-y-4">
            {[
              [Lock, "Sealed approaches", "Everyone writes their idea in private. All are revealed together, so nobody is spoiled."],
              [Swords, "Duels", "Race a friend on a problem neither of you has seen."],
              [Headphones, "Focus music", "Calm chords, rain, waves or a fireplace, mixed your way."],
            ].map(([Icon, title, text]) => {
              const I = Icon as React.ElementType;
              return (
                <div key={title as string} className="flex gap-3">
                  <I className="mt-1 size-5 shrink-0 text-primary" />
                  <div>
                    <h3 className="font-semibold">{title as string}</h3>
                    <p className="text-sm text-muted-foreground">{text as string}</p>
                  </div>
                </div>
              );
            })}
            <MusicDemo />
          </Reveal>
        </div>
      </Section>

      <Section id="rewards" eyebrow="make it a game" title={<>Level up by <span className="text-gradient">actually learning.</span></>} lead="XP, ranks, daily quests, topic boss battles, streak freezes and colours you unlock.">
        <div className="mx-auto max-w-2xl">
          <GameDemo />
        </div>
      </Section>

      <section className="mx-auto max-w-4xl px-6 pb-24">
        <Reveal>
          <div className="glass relative overflow-hidden rounded-[2rem] px-6 py-16 text-center">
            <div aria-hidden className="absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_120%,color-mix(in_oklab,var(--primary)_35%,transparent),transparent)]" />
            <h2 className="relative text-balance text-3xl font-semibold tracking-tight sm:text-5xl">Your next solve should stay solved.</h2>
            <p className="relative mx-auto mt-4 max-w-lg text-muted-foreground">Create an account and a guided tour will show you around in two minutes.</p>
            <div className="relative mt-8">
              <MagneticButton asChild size="lg">
                <Link href={cta.href}>
                  {cta.label} <ArrowRight />
                </Link>
              </MagneticButton>
            </div>
          </div>
        </Reveal>
      </section>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-6 py-8 text-xs text-muted-foreground sm:flex-row">
          <span className="font-mono">grindset · grind smart.</span>
          <span>Platform names belong to their owners. Grindset links to problems and does not copy their statements.</span>
        </div>
      </footer>
    </main>
  );
}
