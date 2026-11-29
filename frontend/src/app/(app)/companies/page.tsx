"use client";

import { ArrowLeft, CalendarClock, Pencil, Search, Swords, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { PlanView, usePlan } from "@/components/company/plan";
import { ProblemList } from "@/components/problems/problem-list";
import { ProgressBar, ProgressRing } from "@/components/problems/progress-ring";
import { Button } from "@/components/ui/button";
import { GlassCard, SpotlightCard } from "@/components/ui/glass-card";
import { Skeleton } from "@/components/ui/loaders";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmt } from "@/lib/problem-meta";
import type { CompanyCard, CompanyDetail, OaNote } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

const TIERS = [
  ["all", "All"],
  ["product", "Product"],
  ["service", "Service"],
  ["startup", "Startup"],
] as const;

const ringColor = (n: number) => (n >= 70 ? "var(--syntax-string)" : n >= 35 ? "var(--syntax-number)" : "var(--primary)");

function Readiness({ value, size }: { value: number; size: number }) {
  return (
    <ProgressRing value={value} total={100} size={size} stroke={Math.round(size / 13)} color={ringColor(value)}>
      <span className="font-mono font-semibold" style={{ fontSize: size / 4.2 }}>
        {value}%
      </span>
    </ProgressRing>
  );
}

function Hub() {
  const { data: companies } = useApi<CompanyCard[]>("/company-prep", { revalidateOnMount: true });
  const { data: plan } = usePlan();
  const [tier, setTier] = useState<(typeof TIERS)[number][0]>("all");
  const [q, setQ] = useState("");
  const shown = companies?.filter((c) => (tier === "all" || c.tier === tier) && c.name.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <div className="space-y-5 pt-2">
      <section className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <p className="font-mono text-xs text-comment">{"// know what they ask"}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
            Companies. <span className="text-gradient">Pick your target.</span>
          </h1>
        </div>
        <Button asChild>
          <Link href="/companies?view=plan">
            <CalendarClock /> {plan ? `Plan: ${plan.days_left} days left` : "Interview countdown"}
          </Link>
        </Button>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <label className="glass flex h-10 min-w-48 flex-1 items-center gap-2 rounded-full px-4">
          <Search className="size-4 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search companies..." aria-label="Search companies" className="h-full w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground/60" />
        </label>
        <div className="flex gap-1">
          {TIERS.map(([id, label]) => (
            <button key={id} aria-pressed={tier === id} onClick={() => setTier(id)} className={cn("rounded-full px-3.5 py-1.5 text-sm transition-colors", tier === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {!shown ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
          {Array.from({ length: 9 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-3xl" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <p className="py-10 text-center font-mono text-sm text-muted-foreground">{"> no company matches."}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
          {shown.map((c, i) => (
            <motion.li key={c.slug} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.025 }}>
              <Link href={`/companies?c=${c.slug}`} className="block h-full rounded-3xl">
                <SpotlightCard className="h-full p-4" tilt={false}>
                  <div className="flex items-center gap-4">
                    <Readiness value={c.readiness} size={64} />
                    <div className="min-w-0">
                      <h2 className="truncate font-semibold tracking-tight">{c.name}</h2>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {c.source === "reported" ? `${fmt.format(c.questions)} reported` : "practice set"} · {c.solved} solved
                      </p>
                    </div>
                  </div>
                </SpotlightCard>
              </Link>
            </motion.li>
          ))}
        </ul>
      )}
    </div>
  );
}

function OaNotes({ slug }: { slug: string }) {
  const { data: notes, mutate } = useApi<OaNote[]>(`/company-prep/${slug}/notes`, { keepPreviousData: false });
  const [editing, setEditing] = useState<{ id: string | null; title: string; content: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const field = "w-full rounded-2xl border border-input bg-[var(--glass-fill)] px-4 py-2.5 text-sm outline-none placeholder:text-muted-foreground/55 focus-visible:border-primary/60";

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
      await mutate();
      setEditing(null);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <GlassCard className="space-y-3 p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold tracking-tight">OA pattern notes</h2>
        {!editing && (
          <Button size="sm" variant="glass" onClick={() => setEditing({ id: null, title: "", content: "" })}>
            Add note
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">Your own record of their online assessment: sections, time, question types, what seniors told you.</p>
      {editing && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const body = { title: editing.title, content: editing.content };
            void run(() => (editing.id ? api(`/company-prep/notes/${editing.id}`, { method: "PUT", body }) : api(`/company-prep/${slug}/notes`, { method: "POST", body })));
          }}
        >
          <input autoFocus required maxLength={128} value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} placeholder="Title, e.g. On-campus OA 2026" aria-label="Note title" className={field} />
          <textarea required rows={5} maxLength={20_000} value={editing.content} onChange={(e) => setEditing({ ...editing, content: e.target.value })} placeholder="2 coding questions, 90 minutes..." aria-label="Note" className={field} />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" loading={busy}>
              Save
            </Button>
          </div>
        </form>
      )}
      {notes?.map((n) => (
        <article key={n.id} className="rounded-2xl bg-foreground/[0.04] p-4">
          <div className="flex items-start gap-2">
            <h3 className="mr-auto text-sm font-semibold">{n.title}</h3>
            <button onClick={() => setEditing({ id: n.id, title: n.title, content: n.content })} className="rounded-full p-1 text-muted-foreground hover:text-foreground" aria-label={`Edit ${n.title}`}>
              <Pencil className="size-3.5" />
            </button>
            <button
              onClick={() => toast("Delete this note?", { action: { label: "Delete", onClick: () => void run(() => api(`/company-prep/notes/${n.id}`, { method: "DELETE" })) } })}
              className="rounded-full p-1 text-muted-foreground hover:text-destructive"
              aria-label={`Delete ${n.title}`}
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
          <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{n.content}</p>
        </article>
      ))}
    </GlassCard>
  );
}

function Company({ slug }: { slug: string }) {
  const { data: c, error } = useApi<CompanyDetail>(`/company-prep/${slug}`, { revalidateOnMount: true, keepPreviousData: false });
  if (error)
    return (
      <GlassCard className="mt-8 p-8 text-center font-mono text-sm">
        {"> company not found. "}
        <Link href="/companies" className="text-primary hover:underline">all companies</Link>
      </GlassCard>
    );
  if (!c) return <Skeleton className="mt-2 h-72 rounded-3xl" />;
  const practice = c.source === "practice";

  return (
    <div className="space-y-5 pt-2">
      <Link href="/companies" className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" /> companies
      </Link>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(360px,420px)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
      <GlassCard className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center">
        <Readiness value={c.readiness} size={128} />
        <div className="min-w-0 flex-1">
          <h1 className="text-3xl font-semibold tracking-tight">{c.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Readiness estimate: 60% practice in their topics, 40% their top questions. A shaky solve counts half.
          </p>
          <p className="mt-2 font-mono text-xs text-muted-foreground">
            {c.solved}/{fmt.format(c.questions)} solved · easy {c.difficulty.easy} · medium {c.difficulty.medium} · hard {c.difficulty.hard}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button asChild size="sm">
              <Link href={`/companies?view=plan&c=${c.slug}`}>
                <CalendarClock /> Countdown plan
              </Link>
            </Button>
            <Button asChild size="sm" variant="glass">
              <Link href="/practice?tool=contest">
                <Swords /> Mock contest
              </Link>
            </Button>
          </div>
        </div>
      </GlassCard>

      {practice && (
        <p role="note" className="rounded-2xl border border-number/30 bg-number/10 px-4 py-3 text-sm">
          {c.reported > 0 ? `Only ${c.reported} reported ${c.name} questions in our data, ` : `We have no reported ${c.name} questions, `}
          so this is a general {c.tier === "service" ? "fundamentals" : "interview"} practice set
          {c.reported > 0 ? " with those listed first" : ""}. It is not a list of what {c.name} asks.
        </p>
      )}

      <div className="space-y-4">
        <GlassCard className="p-5">
          <h2 className="mb-3 font-semibold tracking-tight">{practice ? "Topics in this set" : "What they ask"}</h2>
          <ul className="space-y-3">
            {c.topics.map((t) => (
              <li key={t.slug}>
                <Link href={`/topics/${t.slug}`} className="block rounded-xl hover:text-primary">
                  <div className="mb-1 flex justify-between gap-2 text-sm">
                    <span>
                      {t.name} <span className="font-mono text-[11px] text-muted-foreground">{t.share}%</span>
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {t.solved}/{t.target} solved
                    </span>
                  </div>
                  <ProgressBar value={t.score} total={100} color={ringColor(t.score)} />
                </Link>
              </li>
            ))}
          </ul>
        </GlassCard>
        <div className="space-y-4">
          <GlassCard className="p-5">
            <h2 className="mb-2 font-semibold tracking-tight">Weak topics</h2>
            {c.weak.length === 0 ? (
              <p className="text-sm text-muted-foreground">No weak spots in their main topics. 🔥</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {c.weak.map((t) => (
                  <li key={t.slug} className="flex items-center justify-between gap-2">
                    <span>{t.name}</span>
                    <Button asChild size="sm" variant="ghost">
                      <Link href={`/topics/${t.slug}`}>Practise →</Link>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </GlassCard>
          <OaNotes slug={c.slug} />
        </div>
      </div>

      </div>
      <section className="min-w-0 space-y-2">
        <h2 className="text-lg font-semibold tracking-tight">{practice ? "Practice set" : "Most asked first"}</h2>
        <ProblemList key={c.slug} path={`/company-prep/${c.slug}/questions`} ladder={false} showTopics />
      </section>
      </div>
    </div>
  );
}

function CompaniesView() {
  const { user } = useAuth();
  const params = useSearchParams();
  if (!user) return null;
  const slug = params.get("c");

  if (params.get("view") === "plan")
    return (
      <div className="space-y-4 pt-2">
        <Link href={slug ? `/companies?c=${slug}` : "/companies"} className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-3.5" /> {slug ?? "companies"}
        </Link>
        <PlanView initialCompany={slug} />
      </div>
    );
  return slug ? <Company key={slug} slug={slug} /> : <Hub />;
}

export default function CompaniesPage() {
  return (
    <Suspense>
      <CompaniesView />
    </Suspense>
  );
}
