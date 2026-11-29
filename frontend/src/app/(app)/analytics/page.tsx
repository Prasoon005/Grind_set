"use client";

import { Lightbulb, Table2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Bars, Columns, Radar } from "@/components/analytics/charts";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { Skeleton } from "@/components/ui/loaders";
import { useAuth } from "@/lib/auth";
import { PLATFORMS } from "@/lib/problem-meta";
import type { Analytics, Platform } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const SHORT: Record<string, string> = { arrays: "Arrays", "binary-search": "Bin search", strings: "Strings", trees: "Trees", graphs: "Graphs", dp: "DP", greedy: "Greedy", "stack-queue": "Stack/Q" };
const DIFF = [
  ["easy", "Easy", "var(--syntax-string)"],
  ["medium", "Medium", "var(--syntax-number)"],
  ["hard", "Hard", "var(--destructive)"],
  ["unrated", "Unrated", "var(--muted-foreground)"],
] as const;

const shortDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });

function Card({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <GlassCard className={`min-w-0 p-5 ${className ?? ""}`}>
      <h2 className="mb-3 font-semibold tracking-tight">{title}</h2>
      {children}
    </GlassCard>
  );
}

const empty = (text: string) => <p className="py-6 text-center font-mono text-xs text-muted-foreground">{`> ${text}`}</p>;

export default function AnalyticsPage() {
  const { user } = useAuth();
  const { data: a } = useApi<Analytics>("/analytics", { revalidateOnMount: true });
  const [table, setTable] = useState(false);
  if (!user) return null;

  const timed = (a?.topics ?? []).filter((t) => t.avg_minutes !== null).sort((x, y) => y.avg_minutes! - x.avg_minutes!);

  return (
    <div className="space-y-5 pt-2">
      <section className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <p className="font-mono text-xs text-comment">{"// numbers don't lie"}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
            Analytics. <span className="text-gradient">Know where you stand.</span>
          </h1>
        </div>
        <Button variant="glass" size="sm" onClick={() => setTable((v) => !v)} aria-pressed={table}>
          <Table2 /> {table ? "Hide table" : "Table view"}
        </Button>
      </section>

      {!a ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-72 rounded-3xl" />
          ))}
        </div>
      ) : (
        <>
          {a.suggestions.length > 0 && (
            <ul className="grid gap-3 md:grid-cols-3">
              {a.suggestions.map((s) => (
                <li key={s.slug}>
                  <Link href={`/topics/${s.slug}`} className="glass flex h-full gap-3 rounded-2xl p-4 transition-transform hover:-translate-y-0.5">
                    <Lightbulb className="mt-0.5 size-5 shrink-0 text-number" />
                    <span>
                      <span className="block text-sm font-medium">{s.text}</span>
                      <span className="text-xs text-muted-foreground">{s.reason}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
            <Card title="Topic strength">
              <Radar data={a.radar.map((t) => ({ label: t.name, short: SHORT[t.slug] ?? t.name, value: t.strength }))} />
              <p className="mt-2 text-xs text-muted-foreground">12 clean solves in a topic is full strength. Stuck, shaky or forgotten problems pull it down.</p>
            </Card>
            <Card title={`Solved per week · ${a.total_solved} in total`}>
              <Columns unit="solved" data={a.weekly.map((w) => ({ label: shortDate(w.week), full: `Week of ${shortDate(w.week)}`, value: w.solved }))} />
            </Card>
            <div className="grid min-w-0 content-stretch gap-4 lg:col-span-2 lg:grid-cols-2 2xl:col-span-1 2xl:grid-cols-1">
            <Card title="By difficulty">
              {a.total_solved === 0 ? empty("solve something first.") : <Bars data={DIFF.filter(([k]) => k !== "unrated" || a.difficulty.unrated).map(([k, label, color]) => ({ label, value: a.difficulty[k] ?? 0, color }))} />}
            </Card>
            <Card title="By platform">
              {a.platforms.length === 0 ? empty("nothing to split yet.") : <Bars data={a.platforms.map((p) => ({ label: PLATFORMS[p.platform as Platform]?.label ?? p.platform, value: p.solved }))} />}
            </Card>
            </div>
            <Card title="Average solve time per topic" className="lg:col-span-2 2xl:col-span-3">
              {timed.length === 0 ? empty("use the solve timer and times show up here.") : <Bars data={timed.map((t) => ({ label: t.name, value: t.avg_minutes!, text: `${t.avg_minutes} min` }))} />}
            </Card>
          </div>

          {table && (
            <Card title="All topics">
              <div className="overflow-x-auto">
                <table className="w-full min-w-96 text-left text-sm">
                  <thead className="font-mono text-xs text-muted-foreground">
                    <tr>
                      <th className="py-1.5 font-normal">Topic</th>
                      <th className="text-right font-normal">Solved</th>
                      <th className="text-right font-normal">Strength</th>
                      <th className="text-right font-normal">Avg min</th>
                    </tr>
                  </thead>
                  <tbody>
                    {a.topics.map((t) => (
                      <tr key={t.slug} className="border-t border-foreground/10">
                        <td className="py-1.5">{t.name}</td>
                        <td className="text-right font-mono">{t.solved}</td>
                        <td className="text-right font-mono">{t.strength}</td>
                        <td className="text-right font-mono">{t.avg_minutes ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
