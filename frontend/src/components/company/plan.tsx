"use client";

/** "Interview in N days": a daily plan that ticks itself off from real solves and revisions. */
import { CalendarClock, Check, ChevronDown, Code2, RotateCcw } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { DifficultyBadge } from "@/components/problems/badges";
import { ProgressBar } from "@/components/problems/progress-ring";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { Skeleton } from "@/components/ui/loaders";
import { PopoverSelect } from "@/components/ui/popover-select";
import { api, ApiError } from "@/lib/api";
import type { CompanyCard, Plan, PlanDay, PlanItem } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

export const usePlan = () => useApi<Plan | null>("/company-prep/plan", { revalidateOnMount: true, revalidateOnFocus: true });

const fmtDay = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

function PlanSetup({ initialCompany, onDone }: { initialCompany: string | null; onDone: (p: Plan) => void }) {
  const { data: companies } = useApi<CompanyCard[]>("/company-prep");
  const [company, setCompany] = useState<string | null>(initialCompany);
  const [days, setDays] = useState(10);
  const [perDay, setPerDay] = useState(3);
  const [busy, setBusy] = useState(false);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      onDone(await api<Plan>("/company-prep/plan", { method: "POST", body: { company, days, per_day: perDay } }));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : "Couldn't make the plan");
    } finally {
      setBusy(false);
    }
  }

  const number = "mt-1.5 h-10 w-full rounded-full border border-input bg-[var(--glass-fill)] px-4 text-sm outline-none focus-visible:border-primary/60";
  return (
    <GlassCard className="relative z-10 p-6 sm:p-8">
      <h2 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
        <CalendarClock className="size-6 text-primary" /> Interview countdown
      </h2>
      <p className="mt-1.5 text-sm text-muted-foreground">Weak topics first, harder as the date gets close, one old solve revised daily, last day revision only.</p>
      <form onSubmit={create} className="mt-5 grid gap-4 sm:grid-cols-[1fr_140px_140px_auto] sm:items-end">
        <PopoverSelect value={company} onChange={setCompany} options={(companies ?? []).map((c) => ({ value: c.slug, label: c.name }))} placeholder="Any company" searchable />
        <label className="text-xs text-muted-foreground">
          Days left
          <input type="number" min={1} max={60} required value={days} onChange={(e) => setDays(Number(e.target.value))} className={number} />
        </label>
        <label className="text-xs text-muted-foreground">
          New per day
          <input type="number" min={1} max={6} required value={perDay} onChange={(e) => setPerDay(Number(e.target.value))} className={number} />
        </label>
        <Button type="submit" loading={busy}>
          Make my plan
        </Button>
      </form>
    </GlassCard>
  );
}

function Task({ item, revise }: { item: PlanItem; revise?: boolean }) {
  return (
    <li className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-foreground/[0.04]">
      <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border", item.done ? "border-string bg-string/20 text-string" : "border-foreground/20")}>
        {item.done && <Check className="size-3" aria-label="done" />}
      </span>
      <span className={cn("min-w-0 flex-1 truncate text-sm", item.done && "text-muted-foreground line-through")}>{item.title}</span>
      <DifficultyBadge difficulty={item.difficulty} />
      <Button asChild size="sm" variant="ghost">
        <Link href={revise ? `/revise?mode=revise_only&problem=${item.id}` : `/editor?problem=${item.id}`}>
          {revise ? <RotateCcw /> : <Code2 />}
          <span className="hidden sm:inline">{revise ? "Revise" : "Solve"}</span>
        </Link>
      </Button>
    </li>
  );
}

export function DayTasks({ day }: { day: PlanDay }) {
  return (
    <div className="space-y-2">
      {day.problems.length > 0 && (
        <ul>
          {day.problems.map((p) => (
            <Task key={p.id} item={p} />
          ))}
        </ul>
      )}
      {day.revise.length > 0 && (
        <div>
          <p className="px-2 font-mono text-[11px] text-comment">{"// revise"}</p>
          <ul>
            {day.revise.map((p) => (
              <Task key={p.id} item={p} revise />
            ))}
          </ul>
        </div>
      )}
      {day.problems.length + day.revise.length === 0 && <p className="px-2 font-mono text-xs text-muted-foreground">{"// rest day"}</p>}
    </div>
  );
}

function DayCard({ day, today }: { day: PlanDay; today: string }) {
  const isToday = day.date === today;
  const [open, setOpen] = useState(isToday);
  const items = [...day.problems, ...day.revise];
  const done = items.filter((i) => i.done).length;
  return (
    <li className={cn("glass rounded-2xl", isToday && "ring-2 ring-primary/50")}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <span className="font-mono text-xs text-muted-foreground">Day {day.day}</span>
        <span className="text-sm font-medium">{fmtDay(day.date)}</span>
        {isToday && <span className="rounded-full bg-primary/20 px-2 py-0.5 font-mono text-[10px] text-primary">today</span>}
        <span className="hidden truncate text-sm text-muted-foreground sm:inline">{day.topic_name ?? (day.problems.length ? "Mixed" : "Revision day")}</span>
        <span className={cn("ml-auto font-mono text-xs", done === items.length && items.length ? "text-string" : "text-muted-foreground")}>
          {done}/{items.length}
        </span>
        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="border-t px-3 py-3">
              <DayTasks day={day} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

export function PlanView({ initialCompany }: { initialCompany: string | null }) {
  const { data: plan, mutate } = usePlan();
  const [replacing, setReplacing] = useState(false);

  if (plan === undefined) return <Skeleton className="h-64 rounded-3xl" />;
  const save = async (p: Plan) => {
    await mutate(p, { revalidate: false });
    setReplacing(false);
    toast.success("Plan ready");
  };
  // Arriving from a company page with a different plan active: offer a new one straight away.
  if (!plan || replacing || (initialCompany && plan.company !== initialCompany))
    return (
      <div className="space-y-3">
        <PlanSetup initialCompany={initialCompany ?? plan?.company ?? null} onDone={save} />
        {plan && <p className="text-center text-xs text-muted-foreground">Making a new plan replaces your current one{plan.company_name ? ` (${plan.company_name})` : ""}.</p>}
      </div>
    );

  async function remove() {
    try {
      await api("/company-prep/plan", { method: "DELETE" });
      await mutate(null, { revalidate: false });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't remove the plan");
    }
  }

  return (
    <div className="space-y-3">
      <GlassCard className="space-y-3 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="mr-auto text-2xl font-semibold tracking-tight">
            {plan.company_name ?? "Interview"} in <span className="text-gradient">{plan.days_left === 0 ? "0 days. All the best!" : `${plan.days_left} ${plan.days_left === 1 ? "day" : "days"}`}</span>
          </h2>
          <Button size="sm" variant="glass" onClick={() => setReplacing(true)}>
            New plan
          </Button>
          <Button size="sm" variant="ghost" onClick={() => toast("Delete this plan?", { action: { label: "Delete", onClick: () => void remove() } })}>
            Delete
          </Button>
        </div>
        <ProgressBar value={plan.completed} total={plan.total} />
        <p className="font-mono text-xs text-muted-foreground">
          {plan.completed}/{plan.total} done · interview on {fmtDay(plan.interview_date)}
        </p>
      </GlassCard>
      <ol className="grid grid-cols-1 items-start gap-2 lg:grid-cols-2 2xl:grid-cols-3">
        {plan.days.map((d) => (
          <DayCard key={d.day} day={d} today={plan.today} />
        ))}
      </ol>
    </div>
  );
}
