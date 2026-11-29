"use client";

/** Mock contest: 2-3 unsolved problems against the clock, then a report. */
import { Check, Code2, Flag, Play, Trophy } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { DifficultyBadge, PlatformLink } from "@/components/problems/badges";
import { ProgressRing } from "@/components/problems/progress-ring";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { Skeleton } from "@/components/ui/loaders";
import { PopoverSelect } from "@/components/ui/popover-select";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { confetti, timerTone } from "@/lib/feedback";
import { formatDuration, useTrack } from "@/lib/tracking";
import type { Company, Contest, ContestSummary, TopicNode } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";
import { HowItWorks, ToolHeader } from "./shared";

function Segmented<T extends number>({ label, options, value, onChange, suffix }: { label: string; options: T[]; value: T; onChange: (v: T) => void; suffix: string }) {
  return (
    <fieldset>
      <legend className="mb-1.5 font-mono text-[11px] text-comment">{`// ${label}`}</legend>
      <div className="flex gap-1 rounded-full bg-foreground/[0.05] p-0.5">
        {options.map((o) => (
          <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(o)} className={cn("flex-1 rounded-full px-4 py-1.5 text-sm transition-colors", value === o ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
            {o} {suffix}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Setup() {
  const router = useRouter();
  const [duration, setDuration] = useState<45 | 60 | 90>(60);
  const [count, setCount] = useState<2 | 3>(3);
  const [topic, setTopic] = useState<string | null>(null);
  const [company, setCompany] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: topics } = useApi<TopicNode[]>("/topics");
  const { data: companies } = useApi<Company[]>("/companies");
  const { data: history } = useApi<ContestSummary[]>("/practice/contests");
  const { mutate } = useApi<Contest | null>("/practice/contests/active");
  const topicOptions = useMemo(
    () => (topics ?? []).flatMap((t) => [{ value: t.slug, label: t.name }, ...t.children.map((c) => ({ value: c.slug, label: `${t.name} › ${c.name}` }))]),
    [topics],
  );

  async function start() {
    setBusy(true);
    try {
      const c = await api<Contest>("/practice/contests", { method: "POST", body: { duration_minutes: duration, count, topic, company } });
      await mutate(c, { revalidate: false });
      router.replace("/practice?tool=contest");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't start the contest");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <GlassCard className="relative z-10 space-y-5 p-6 sm:p-8">
        <h2 className="text-2xl font-semibold tracking-tight">Mock contest</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Segmented label="duration" options={[45, 60, 90]} value={duration} onChange={setDuration} suffix="min" />
          <Segmented label="problems" options={[2, 3]} value={count} onChange={setCount} suffix="Q" />
          <PopoverSelect value={topic} onChange={setTopic} options={topicOptions} placeholder="Any topic" searchable />
          <PopoverSelect value={company} onChange={setCompany} options={(companies ?? []).map((c) => ({ value: c.slug, label: c.name }))} placeholder="Any company" searchable />
        </div>
        <p className="text-sm text-muted-foreground">Unsolved problems, easy to hard. Topics stay hidden. The clock keeps running if you close the tab.</p>
        <Button size="lg" onClick={start} loading={busy}>
          {!busy && <Play />} Start the clock
        </Button>
      </GlassCard>
      {history && history.length === 0 && (
        <HowItWorks steps={["Pick a length, a topic or a company.", "Solve on the platform or in the editor while the clock runs.", "Mark each one solved, or let account sync do it.", "Read your report, then upsolve what's left."]} />
      )}
      {history && history.length > 0 && (
        <GlassCard className="p-5">
          <p className="mb-2 text-sm text-muted-foreground">Past contests</p>
          <ul>
            {history.map((h) => (
              <li key={h.id}>
                <Link href={`/practice?tool=contest&id=${h.id}`} className="flex items-center justify-between rounded-xl px-3 py-2 text-sm hover:bg-foreground/[0.05]">
                  <span>{new Date(h.started_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })} · {h.duration_minutes} min</span>
                  <span className="font-mono text-xs">{h.solved}/{h.total} solved</span>
                </Link>
              </li>
            ))}
          </ul>
        </GlassCard>
      )}
    </div>
  );
}

function Running({ contest, onChange, refetch }: { contest: Contest; onChange: (c: Contest) => void; refetch: () => void }) {
  const router = useRouter();
  const { user } = useAuth();
  const { refresh } = useTrack();
  // Count down from what the server said; every refetch resyncs the deadline.
  const [left, setLeft] = useState(contest.seconds_left);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const endsAt = Date.now() + contest.seconds_left * 1000;
    const t = setInterval(() => setLeft(Math.max(0, Math.round((endsAt - Date.now()) / 1000))), 500);
    return () => clearInterval(t);
  }, [contest.seconds_left]);

  const over = left === 0;
  const settings = user?.settings;
  useEffect(() => {
    if (!over) return;
    timerTone(settings);
    refetch();
    router.replace(`/practice?tool=contest&id=${contest.id}`);
  }, [over]); // eslint-disable-line react-hooks/exhaustive-deps -- once, when the clock hits zero

  async function mark(problemId: string, solved: boolean) {
    try {
      onChange(await api<Contest>(`/practice/contests/${contest.id}/problems/${problemId}`, { method: "PUT", body: { solved } }));
      void refresh();
      if (solved) void confetti();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't save");
    }
  }

  async function end(abandon: boolean) {
    setBusy(true);
    try {
      await api<Contest>(`/practice/contests/${contest.id}/finish?abandon=${abandon}`, { method: "POST" });
      refetch();
      router.replace(abandon ? "/practice?tool=contest" : `/practice?tool=contest&id=${contest.id}`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't end the contest");
    } finally {
      setBusy(false);
    }
  }

  const solved = contest.problems.filter((p) => p.solved).length;
  return (
    <GlassCard className="space-y-5 p-5 sm:p-8">
      <div className="flex items-center gap-5">
        <ProgressRing value={left} total={contest.duration_minutes * 60} size={104} stroke={7} color={left < 300 ? "var(--destructive)" : "var(--primary)"}>
          <span className="font-mono text-lg font-semibold tabular-nums" role="timer">
            {formatDuration(left, true)}
          </span>
        </ProgressRing>
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Contest on.</h2>
          <p className="font-mono text-sm text-muted-foreground">
            solved: {solved}/{contest.problems.length}
          </p>
        </div>
      </div>
      <ol className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        {contest.problems.map((p, i) => (
          <li key={p.problem.id} className={cn("rounded-2xl border p-4 transition-colors", p.solved ? "border-string/40 bg-string/[0.08]" : "border-[var(--glass-border)] bg-foreground/[0.03]")}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-muted-foreground">Q{i + 1}</span>
              <h3 className="mr-auto font-semibold tracking-tight">{p.problem.title}</h3>
              <DifficultyBadge difficulty={p.problem.difficulty} />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {p.problem.links.map((l) => (
                <PlatformLink key={l.url} platform={l.platform} url={l.url} />
              ))}
              <span className="ml-auto font-mono text-[11px] text-muted-foreground">{p.attempts} runs</span>
              <Button asChild size="sm" variant="glass">
                <Link href={`/editor?problem=${p.problem.id}`}>
                  <Code2 /> Editor
                </Link>
              </Button>
              <Button size="sm" variant={p.solved ? "glass" : "default"} onClick={() => mark(p.problem.id, !p.solved)}>
                <Check /> {p.solved ? "Undo" : "Solved"}
              </Button>
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap justify-between gap-2">
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => toast("Abandon this contest? No report is kept.", { action: { label: "Abandon", onClick: () => void end(true) } })}>
          Abandon
        </Button>
        <Button variant="glass" onClick={() => end(false)} loading={busy}>
          <Flag /> Finish now
        </Button>
      </div>
    </GlassCard>
  );
}

function Report({ id }: { id: string }) {
  const { data: c, error } = useApi<Contest>(`/practice/contests/${id}`, { revalidateOnMount: true, keepPreviousData: false });
  if (error) return <GlassCard className="mx-auto max-w-3xl p-8 text-center font-mono text-sm">{"> contest not found."}</GlassCard>;
  if (!c || !c.report) return <Skeleton className="mx-auto h-80 max-w-3xl rounded-3xl" />;
  const r = c.report;
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} >
      <GlassCard className="space-y-5 p-6 sm:p-8">
        <div className="flex items-center gap-4">
          <Trophy className="size-9 shrink-0 text-number" />
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">{r.headline}</h2>
            <p className="font-mono text-sm text-muted-foreground">
              {r.solved}/{r.total} solved · {formatDuration(r.seconds_used)} of {c.duration_minutes}m used
            </p>
          </div>
        </div>
        <ul className="space-y-2">
          {r.problems.map((row) => {
            const p = c.problems.find((x) => x.problem.id === row.problem_id);
            if (!p) return null;
            return (
              <li key={row.problem_id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-foreground/[0.04] px-4 py-3 text-sm">
                <span className={row.solved ? "text-string" : "text-destructive"}>{row.solved ? "✓" : "✗"}</span>
                <span className="mr-auto">{p.problem.title}</span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {row.solved ? `${formatDuration(row.took_seconds ?? 0, true)} taken` : "upsolve"} · {row.attempts} runs · {row.hints} hints
                </span>
                {!row.solved && (
                  <Button asChild size="sm" variant="glass">
                    <Link href={`/editor?problem=${row.problem_id}`}>
                      <Code2 /> Upsolve
                    </Link>
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        <Button asChild>
          <Link href="/practice?tool=contest">New contest</Link>
        </Button>
      </GlassCard>
    </motion.div>
  );
}

export function ContestTool({ id }: { id: string | null }) {
  const { data: active, mutate, isLoading } = useApi<Contest | null>("/practice/contests/active", { refreshInterval: 30_000, revalidateOnFocus: true });
  return (
    <div className="space-y-5 pt-2">
      <ToolHeader title="mock contest" />
      {id ? (
        <Report id={id} />
      ) : isLoading && active === undefined ? (
        <Skeleton className="mx-auto h-80 max-w-3xl rounded-3xl" />
      ) : active ? (
        <Running key={active.id} contest={active} onChange={(c) => void mutate(c, { revalidate: false })} refetch={() => void mutate()} />
      ) : (
        <Setup />
      )}
    </div>
  );
}
