"use client";

import { Bell, BellRing, Check, ExternalLink, ListPlus, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ProblemPicker } from "@/components/practice/shared";
import { DifficultyBadge, PlatformDot } from "@/components/problems/badges";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { Skeleton } from "@/components/ui/loaders";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PLATFORMS } from "@/lib/problem-meta";
import { formatDuration } from "@/lib/tracking";
import type { Calendar, ContestEvent, Message, UpsolveItem } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.detail : "Something went wrong");
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function Event({ c, past, onRemind, onUpsolve }: { c: ContestEvent; past?: boolean; onRemind: (c: ContestEvent, minutes: number | null) => void; onUpsolve: (c: ContestEvent) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <li className={cn("flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3", c.running ? "bg-string/10 ring-1 ring-string/40" : "bg-foreground/[0.04]")}>
      <PlatformDot platform={c.platform} />
      <div className="min-w-0 flex-1 basis-48">
        <a href={c.url ?? "#"} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1.5 text-sm font-medium hover:text-primary">
          <span className="truncate">{c.name}</span> <ExternalLink className="size-3 shrink-0 opacity-60" />
        </a>
        <p className="font-mono text-[11px] text-muted-foreground">
          {PLATFORMS[c.platform].label} · {c.running ? "live now" : when(c.start_time)} · {formatDuration(c.duration_seconds)}
        </p>
      </div>
      {past ? (
        c.platform === "codeforces" && (
          <Button
            size="sm"
            variant="glass"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await onUpsolve(c);
              setBusy(false);
            }}
          >
            {!busy && <ListPlus />} Upsolve
          </Button>
        )
      ) : c.running ? null : (
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {c.remind_minutes ? <BellRing className="size-4 text-primary" /> : <Bell className="size-4" />}
          <select
            value={c.remind_minutes ?? ""}
            onChange={(e) => onRemind(c, e.target.value ? Number(e.target.value) : null)}
            aria-label={`Email reminder for ${c.name}`}
            className="h-8 rounded-full border border-input bg-[var(--background)] px-2 text-xs"
          >
            <option value="">No reminder</option>
            <option value="15">15 min before</option>
            <option value="60">1 hour before</option>
            <option value="1440">1 day before</option>
          </select>
        </label>
      )}
    </li>
  );
}

function Upsolve() {
  const { data: items, mutate } = useApi<UpsolveItem[]>("/upsolve", { revalidateOnMount: true });

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      await mutate();
    } catch (e) {
      fail(e);
    }
  }

  return (
    <GlassCard className="space-y-3 p-5">
      <div>
        <h2 className="font-semibold tracking-tight">Upsolve list</h2>
        <p className="text-xs text-muted-foreground">What you couldn&apos;t solve in time. Solving one ticks it off.</p>
      </div>
      <ProblemPicker value={null} placeholder="Add a problem..." onChange={(p) => p && void run(async () => toast.success((await api<Message>("/upsolve", { method: "POST", body: { problem_id: p.id } })).message))} />
      {items?.length === 0 && <p className="py-4 text-center font-mono text-xs text-muted-foreground">{"> nothing to upsolve. nice."}</p>}
      <ul className="space-y-1">
        {items?.map((i) => (
          <motion.li layout key={i.id} className="flex items-center gap-2 rounded-xl px-1 py-1.5 hover:bg-foreground/[0.04]">
            <button
              onClick={() => run(() => api(`/upsolve/${i.id}`, { method: "PUT", body: { done: !i.done } }))}
              aria-label={i.done ? `Mark ${i.title} not done` : `Mark ${i.title} done`}
              className={cn("grid size-5 shrink-0 place-items-center rounded-full border", i.done ? "border-string bg-string/20 text-string" : "border-foreground/25")}
            >
              {i.done && <Check className="size-3" />}
            </button>
            <Link href={`/editor?problem=${i.problem_id}`} className="min-w-0 flex-1 hover:text-primary">
              <span className={cn("block truncate text-sm", i.done && "text-muted-foreground line-through")}>{i.title}</span>
              {i.contest && <span className="block truncate font-mono text-[10px] text-muted-foreground">{i.contest}</span>}
            </Link>
            <DifficultyBadge difficulty={i.difficulty} />
            <button onClick={() => run(() => api(`/upsolve/${i.id}`, { method: "DELETE" }))} className="rounded-full p-1 text-muted-foreground hover:text-destructive" aria-label={`Remove ${i.title}`}>
              <Trash2 className="size-3.5" />
            </button>
          </motion.li>
        ))}
      </ul>
    </GlassCard>
  );
}

export default function ContestsPage() {
  const { user } = useAuth();
  const { data: cal, error, mutate } = useApi<Calendar>("/contests", { revalidateOnMount: true });
  const { mutate: refreshUpsolve } = useApi<UpsolveItem[]>("/upsolve");
  if (!user) return null;

  async function remind(c: ContestEvent, minutes: number | null) {
    try {
      const res = minutes
        ? await api<Message>(`/contests/${c.id}/reminder`, { method: "PUT", body: { minutes_before: minutes } })
        : await api<Message>(`/contests/${c.id}/reminder`, { method: "DELETE" });
      toast.success(res.message);
      await mutate();
    } catch (e) {
      fail(e);
    }
  }

  async function upsolve(c: ContestEvent) {
    try {
      const r = await api<{ added: number; solved_in_contest: number; total: number }>(`/contests/${c.id}/upsolve`, { method: "POST" });
      toast.success(`${r.added} added. You've solved ${r.solved_in_contest} of ${r.total}.`);
      await refreshUpsolve();
    } catch (e) {
      fail(e);
    }
  }

  return (
    <div className="space-y-5 pt-2">
      <section>
        <p className="font-mono text-xs text-comment">{"// never miss a round"}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
          Contests. <span className="text-gradient">Compete, then upsolve.</span>
        </h1>
      </section>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-4">
          {error ? (
            <GlassCard className="p-8 text-center font-mono text-sm">{"> couldn't load the calendar."}</GlassCard>
          ) : !cal ? (
            <Skeleton className="h-80 rounded-3xl" />
          ) : (
            <>
              {cal.unavailable.length > 0 && <p role="note" className="rounded-2xl border border-number/30 bg-number/10 px-4 py-2 text-sm">Couldn&apos;t reach {cal.unavailable.join(", ")} just now, so their list may be out of date.</p>}
              <GlassCard className="p-5">
                <h2 className="mb-3 font-semibold tracking-tight">Upcoming</h2>
                {cal.upcoming.length === 0 && <p className="font-mono text-xs text-muted-foreground">{"> nothing announced."}</p>}
                <ul className="space-y-2">
                  {cal.upcoming.map((c) => (
                    <Event key={c.id} c={c} onRemind={remind} onUpsolve={upsolve} />
                  ))}
                </ul>
                <p className="mt-3 text-[11px] text-muted-foreground">Times are in your timezone. Reminders are emailed while the Grindset server is running.</p>
              </GlassCard>
              {cal.past.length > 0 && (
                <GlassCard className="p-5">
                  <h2 className="mb-3 font-semibold tracking-tight">Last two weeks</h2>
                  <ul className="space-y-2">
                    {cal.past.map((c) => (
                      <Event key={c.id} c={c} past onRemind={remind} onUpsolve={upsolve} />
                    ))}
                  </ul>
                </GlassCard>
              )}
            </>
          )}
        </div>
        <Upsolve />
      </div>
    </div>
  );
}
