"use client";

import { Bot, FlaskConical, Gauge, MessageSquareQuote, Timer } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ExplainTool, TleTool } from "@/components/practice/checkers";
import { ContestTool } from "@/components/practice/contest";
import { InterviewTool } from "@/components/practice/interview";
import { StressTool } from "@/components/practice/stress";
import { SpotlightCard } from "@/components/ui/glass-card";
import { useAuth } from "@/lib/auth";
import { formatDuration } from "@/lib/tracking";
import type { Contest, Problem } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

const TOOLS = [
  { id: "contest", title: "Mock contest", text: "2-3 unsolved problems, 45 to 90 minutes, report at the end.", icon: Timer, color: "var(--syntax-number)", wide: true },
  { id: "interview", title: "AI interviewer", text: "Approach first, follow-ups, voice, and a scorecard.", icon: Bot, color: "var(--syntax-keyword)", wide: true },
  { id: "explain", title: "Explain it", text: "Is your approach right? No code given away.", icon: MessageSquareQuote, color: "var(--syntax-string)" },
  { id: "tle", title: "TLE predictor", text: "From constraints to target complexity.", icon: Gauge, color: "var(--syntax-function)" },
  { id: "stress", title: "Stress tester", text: "Edge cases and brute-vs-yours on random inputs.", icon: FlaskConical, color: "var(--destructive)" },
];

const container = { hidden: {}, show: { transition: { staggerChildren: 0.05 } } };
const item = { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0 } };

function Hub() {
  const { data: active } = useApi<Contest | null>("/practice/contests/active", { revalidateOnMount: true });
  return (
    <div className="space-y-6 pt-2">
      <section>
        <p className="font-mono text-xs text-comment">{"// practise like it's the real thing"}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
          Practice. <span className="text-gradient">Train under pressure.</span>
        </h1>
      </section>
      <motion.div variants={container} initial="hidden" animate="show" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        {TOOLS.map((t) => (
          <motion.div key={t.id} variants={item} className={cn(t.wide ? "lg:col-span-3" : "lg:col-span-2")}>
            <Link href={`/practice?tool=${t.id}`} className="block h-full rounded-3xl">
              <SpotlightCard className="h-full p-6">
                <div className="flex items-start justify-between">
                  <t.icon className="size-7" style={{ color: t.color }} />
                  {t.id === "contest" && active && <span className="rounded-full bg-number/15 px-2.5 py-0.5 font-mono text-xs text-number">running · {formatDuration(active.seconds_left)} left</span>}
                </div>
                <h2 className="mt-3 text-lg font-semibold tracking-tight">{t.title}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{t.text}</p>
              </SpotlightCard>
            </Link>
          </motion.div>
        ))}
      </motion.div>
    </div>
  );
}

function PracticeView() {
  const { user } = useAuth();
  const params = useSearchParams();
  const tool = params.get("tool");
  const id = params.get("id");
  const problemId = params.get("problem");
  const { data: problem } = useApi<Problem>(problemId ? `/problems/${problemId}` : null);
  if (!user) return null;
  const initial = problemId && problem?.id === problemId ? { id: problem.id, title: problem.title } : null;

  switch (tool) {
    case "contest":
      return <ContestTool id={id} />;
    case "interview":
      return <InterviewTool key={problemId && !initial ? "wait" : "ready"} id={id} initial={initial} />;
    case "explain":
      return <ExplainTool initial={initial} />;
    case "tle":
      return <TleTool />;
    case "stress":
      return <StressTool />;
    default:
      return <Hub />;
  }
}

export default function PracticePage() {
  return (
    <Suspense>
      <PracticeView />
    </Suspense>
  );
}
