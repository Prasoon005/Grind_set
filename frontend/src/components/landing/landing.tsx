"use client";

import "lenis/dist/lenis.css";

import Lenis from "lenis";
import { ArrowRight, BarChart3, Bot, Brain, Building2, CalendarClock, Code2, Headphones, Layers, Lock, Maximize, NotebookPen, Square, Swords, Volume2 } from "lucide-react";
import { motion, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useFullscreen } from "@/components/layout/top-actions";
import { Button } from "@/components/ui/button";
import { FlowPaths } from "@/components/ui/flow-paths";
import { LiquidMetalButton } from "@/components/ui/liquid-metal-button";
import { PendulumWipeHero } from "@/components/ui/pendulum-wipe-hero";
import { ambienceState, startAmbience, stopAmbience, subscribeAmbience } from "@/lib/ambience";
import { useAuth } from "@/lib/auth";
import { useMotionEnabled } from "@/lib/hooks";
import { speak, stopSpeaking } from "@/lib/voice";
import { cn } from "@/lib/utils";
import { JourneyRail, type Stop } from "./journey-rail";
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
  { icon: Layers, title: "Topic ladders", text: "Every pattern from easy to hard, with questions from many platforms in one place.", color: "var(--line-blue)" },
  { icon: Brain, title: "Revision engine", text: "Spaced repetition, bug hunt, fill in the blanks and pattern flash.", color: "var(--line-violet)" },
  { icon: Code2, title: "Built-in editor", text: "C++, Java and Python with snippets, sample tests and full screen focus.", color: "var(--line-green)" },
  { icon: NotebookPen, title: "Smart notes", text: "Type or speak; get a clean note with the mistakes to avoid.", color: "var(--line-yellow)" },
  { icon: Bot, title: "AI interviewer", text: "Approach first, follow-up questions, voice and a scorecard.", color: "var(--line-red)" },
  { icon: Building2, title: "Company prep", text: "Readiness score and a day-by-day countdown plan.", color: "var(--line-magenta)" },
  { icon: BarChart3, title: "Analytics", text: "Know your weak topics and what to practise next.", color: "var(--line-pink)" },
  { icon: CalendarClock, title: "Contest calendar", text: "Reminders before, upsolve list after.", color: "var(--line-grey)" },
];

const SPOKEN =
  "Welcome to Grindset. Pick a topic, solve problems from every major platform, and let the revision engine bring them back before you forget. When you sign up, I will walk you through every screen.";

function useSmoothScroll(enabled: boolean) {
  const lenis = useRef<Lenis | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const instance = new Lenis({ autoRaf: true, lerp: 0.11, anchors: { offset: -80 } });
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

/** The feature list drawn as two metro lines: every feature is a station. */
function FeatureMap() {
  const halves = [FEATURES.slice(0, 4), FEATURES.slice(4)];
  return (
    <div className="grid gap-x-16 gap-y-2 md:grid-cols-2">
      {halves.map((half, h) => (
        <ol key={h} className="relative">
          {half.map((f, i) => (
            <Reveal key={f.title} delay={i * 0.06}>
              <li className="relative grid grid-cols-[2.5rem_1fr] gap-4 pb-9">
                {i < half.length - 1 && <span aria-hidden className="absolute bottom-0 left-[1.1rem] top-5 w-[5px] rounded-full" style={{ background: f.color }} />}
                <span className="relative z-10 mt-1 grid size-[2.35rem] place-items-center rounded-full border-[4px] bg-background" style={{ borderColor: f.color }}>
                  <f.icon className="size-4" style={{ color: f.color }} />
                </span>
                <div>
                  <h3 className="text-xl font-bold">{f.title}</h3>
                  <p className="mt-1 max-w-md text-muted-foreground">{f.text}</p>
                </div>
              </li>
            </Reveal>
          ))}
        </ol>
      ))}
    </div>
  );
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
    <motion.span style={{ opacity, filter: blur }} className="glass rounded-lg px-4 py-2 text-sm font-medium">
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

const STOPS: Stop[] = [
  { id: "problem", label: "The problem", color: "var(--line-red)" },
  { id: "features", label: "Everything in one place", color: "var(--line-blue)" },
  { id: "revision", label: "Revision", color: "var(--line-violet)" },
  { id: "notes", label: "Notes", color: "var(--line-green)" },
  { id: "snippets", label: "Snippets", color: "var(--line-yellow)" },
  { id: "together", label: "Together", color: "var(--line-magenta)" },
  { id: "rewards", label: "Rewards", color: "var(--line-pink)" },
];

export function Landing() {
  const { status } = useAuth();
  const motionOn = useMotionEnabled();
  const scrollTo = useSmoothScroll(motionOn);
  const { active: full, toggle: toggleFull } = useFullscreen();
  const { scrollY, scrollYProgress } = useScroll();
  // The hero has its own nav; the glass bar slides in once the hero is scrolled past.
  const [pastHero, setPastHero] = useState(false);
  useMotionValueEvent(scrollY, "change", (y) => setPastHero(y > window.innerHeight * 0.85));
  const signedIn = status === "authenticated";
  // the backdrop runs at full strength on the landing page
  useEffect(() => {
    document.documentElement.dataset.backdrop = "hero";
    return () => {
      delete document.documentElement.dataset.backdrop;
    };
  }, []);
  const cta = signedIn ? { href: "/dashboard", label: "Open your dashboard" } : { href: "/signup", label: "Start practising" };
  const heroActions = signedIn
    ? [{ label: "Dashboard", href: "/dashboard", primary: true }]
    : [
        { label: "Log in", href: "/login" },
        { label: "Sign up", href: "/signup", primary: true },
      ];

  return (
    <main className="relative">
      <motion.div aria-hidden className="fixed inset-x-0 top-0 z-40 h-1 origin-left bg-line-blue" style={{ scaleX: scrollYProgress }} />

      {pastHero && <JourneyRail stops={STOPS} onGo={scrollTo} motionOn={motionOn} />}

      <PendulumWipeHero actions={heroActions} ctaHref={cta.href} ctaLabel={cta.label} autoplay={motionOn} />

      <motion.header
        className="fixed inset-x-0 top-3 z-30 mx-auto w-[calc(100%-1.5rem)] max-w-6xl"
        initial={false}
        animate={pastHero ? { y: 0, opacity: 1 } : { y: -24, opacity: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        style={{ pointerEvents: pastHero ? "auto" : "none" }}
        aria-hidden={!pastHero || undefined}
        inert={!pastHero || undefined}
      >
        <div className="glass flex items-center gap-2 rounded-xl py-2 pl-3 pr-2">
          <Link href="/" className="mr-auto flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-lg bg-foreground font-mono text-[13px] font-semibold text-background">&gt;_</span>
            <span className="font-display text-[17px] font-extrabold">grindset</span>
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
      </motion.header>

      {/* the workspace, right under the hero */}
      <section className="relative mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-14 px-6 py-24 lg:grid-cols-[1.1fr_0.9fr]">
        <FlowPaths className="-z-10 opacity-70 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" count={12} />
        <div className="text-center lg:text-left">
          <div className="lg:[&_h1]:text-6xl">
            <TypingHeadline />
          </div>
          <p className="mx-auto mt-6 max-w-xl text-balance text-lg text-muted-foreground lg:mx-0">
            Practise questions from every major platform, track what you solve, and revise it until it sticks.
            <span className="mt-1 block font-medium text-foreground">Revise smarter. Not harder.</span>
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
            <LiquidMetalButton asChild size="lg">
              <Link href={cta.href}>
                {cta.label} <ArrowRight />
              </Link>
            </LiquidMetalButton>
            <ListenButton />
          </div>
        </div>
        <HeroEditor />
      </section>

      {/* platforms */}
      <div className="overflow-hidden border-y py-5" aria-label="Supported platforms">
        <motion.div className="flex w-max gap-12 font-display text-xl font-bold text-muted-foreground" animate={motionOn ? { x: ["0%", "-50%"] } : undefined} transition={{ duration: 32, repeat: Infinity, ease: "linear" }}>
          {[...PLATFORMS, ...PLATFORMS].map((p, i) => (
            <span key={i} aria-hidden={i >= PLATFORMS.length}>
              {p}
            </span>
          ))}
        </motion.div>
      </div>

      <Section id="problem" line="var(--line-red)" title="Solved 300 problems. Remember thirty?" lead="Solving once feels like progress. A few weeks later the idea is gone.">
        <Forgetting />
      </Section>

      <Section id="features" line="var(--line-blue)" title="One home for your whole preparation.">
        <FeatureMap />
      </Section>

      <Section id="revision" line="var(--line-violet)" title="The app remembers what you are forgetting." lead="One button deals two old problems, leaning towards the shaky ones. They return after 1, 3, 7 and 21 days.">
        <ReviseDemo />
      </Section>

      <Section id="notes" line="var(--line-green)" title="Scribble it. Get it structured." lead="Write or say a rough note; it becomes a clean one with the clue, the approach and the traps.">
        <NotesDemo />
      </Section>

      <Section id="snippets" line="var(--line-yellow)" title="Type less. Think more." lead="Short snippets expand into the code you would otherwise retype every time.">
        <div className="mx-auto max-w-3xl">
          <SnippetDemo />
        </div>
      </Section>

      <Section id="together" line="var(--line-magenta)" title="Study with friends, without spoilers." lead="Invite friends into a room with calm music, a shared timer and a private chat.">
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
                    <span className={cn("figures text-xs", color)}>{state}</span>
                  </motion.div>
                ))}
                <p className="text-center figures text-4xl font-semibold">18:42</p>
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

      <Section id="rewards" line="var(--line-pink)" title="Level up by actually learning." lead="XP, ranks, daily quests, topic boss battles, streak freezes and colours you unlock.">
        <div className="mx-auto max-w-2xl">
          <GameDemo />
        </div>
      </Section>

      <section className="mx-auto max-w-4xl px-6 pb-24">
        <Reveal>
          <div className="dark relative overflow-hidden rounded-3xl border border-white/10 bg-[#0b0e14] px-6 py-20 text-center text-foreground">
            <FlowPaths />
            <div aria-hidden className="absolute inset-0 bg-[radial-gradient(ellipse_50%_60%_at_50%_50%,#0b0e14_30%,transparent_80%)]" />
            <h2 className="relative font-display text-balance text-4xl font-extrabold sm:text-6xl">Your next solve should stay solved.</h2>
            <p className="relative mx-auto mt-4 max-w-lg text-muted-foreground">Create an account and a guided tour will show you around in two minutes.</p>
            <div className="relative mt-8">
              <LiquidMetalButton asChild size="lg">
                <Link href={cta.href}>
                  {cta.label} <ArrowRight />
                </Link>
              </LiquidMetalButton>
            </div>
          </div>
        </Reveal>
      </section>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-6 py-8 text-xs text-muted-foreground sm:flex-row">
          <span className="font-display font-extrabold text-foreground">Grindset. Grind smart.</span>
          <span>Platform names belong to their owners. Grindset links to problems and does not copy their statements.</span>
        </div>
      </footer>
    </main>
  );
}
