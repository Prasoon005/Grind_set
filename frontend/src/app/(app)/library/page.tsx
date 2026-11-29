"use client";

/** SQL practice and GATE previous-year questions. */
import { Database, ExternalLink, GraduationCap, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { ProblemList } from "@/components/problems/problem-list";
import { StatusControl } from "@/components/tracking/status-control";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { Skeleton } from "@/components/ui/loaders";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { GateQuestion } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

const field = "h-10 w-full rounded-full border border-input bg-[var(--background)] px-3.5 text-sm outline-none focus-visible:border-primary/60";

// Checked against the official site; other years aren't linked until verified.
const GATE_2025 = "https://gate2025.iitr.ac.in";
const PAPERS = [1, 2].map((n) => ({
  name: `GATE 2025 Computer Science, Set ${n}`,
  paper: `${GATE_2025}/doc/2025/2025_QP/CS${n}.pdf`,
  key: `${GATE_2025}/doc/2025/2025_Key/CS${n}_Keys.pdf`,
}));
const GATE_TOPICS = [
  "Programming in C", "Recursion", "Arrays", "Stacks & Queues", "Linked Lists", "Trees & BST", "Binary Heaps", "Graphs",
  "Searching & Sorting", "Hashing", "Asymptotic Complexity", "Greedy", "Dynamic Programming", "Divide & Conquer",
  "Graph Traversals", "Spanning Trees", "Shortest Paths",
];

function Sql() {
  const [difficulty, setDifficulty] = useState("");
  const [free, setFree] = useState(true);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} aria-label="Difficulty" className={cn(field, "w-40")}>
          <option value="">All difficulties</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" checked={free} onChange={(e) => setFree(e.target.checked)} className="accent-[var(--primary)]" /> Free only
        </label>
      </div>
      <ProblemList
        key={`${difficulty}-${free}`}
        path={`/problems?domain=sql&sort=frequency${difficulty ? `&difficulty=${difficulty}` : ""}${free ? "&free=true" : ""}`}
        ladder={false}
        emptyHint="run `python -m app.seed sql` to load the SQL questions"
      />
    </div>
  );
}

function Gate() {
  const { data, mutate } = useApi<GateQuestion[]>("/gate", { revalidateOnMount: true });
  const [form, setForm] = useState({ year: 2025, paper: "CS1", number: 1, topic: GATE_TOPICS[0], marks: 1, note: "" });
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.detail : "Something went wrong");

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api<GateQuestion>("/gate", { method: "POST", body: { ...form, note: form.note || null } });
      await mutate();
      setForm((f) => ({ ...f, number: f.number + 1, note: "" }));
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  const shown = data?.filter((q) => !filter || q.topic === filter);

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[360px_1fr]">
      <div className="space-y-4">
        <GlassCard className="p-5">
          <h2 className="mb-2 font-semibold tracking-tight">Official papers</h2>
          <ul className="space-y-2 text-sm">
            {PAPERS.map((p) => (
              <li key={p.name}>
                <p>{p.name}</p>
                <p className="flex gap-3 text-xs">
                  <a href={p.paper} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                    Question paper <ExternalLink className="size-3" />
                  </a>
                  <a href={p.key} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                    Answer key <ExternalLink className="size-3" />
                  </a>
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-muted-foreground">
            From the{" "}
            <a href={GATE_2025} target="_blank" rel="noopener noreferrer" className="underline">
              GATE 2025 organising institute
            </a>
            . Questions aren&apos;t copied here: open the paper, solve, and log it below.
          </p>
        </GlassCard>
        <GlassCard className="p-5">
          <h2 className="mb-3 font-semibold tracking-tight">Log a DS / Algo question</h2>
          <form onSubmit={add} className="grid grid-cols-2 gap-2">
            <label className="text-xs text-muted-foreground">
              Year
              <input type="number" min={1991} max={2100} required value={form.year} onChange={(e) => setForm({ ...form, year: Number(e.target.value) })} className={field} />
            </label>
            <label className="text-xs text-muted-foreground">
              Paper
              <input required maxLength={16} value={form.paper} onChange={(e) => setForm({ ...form, paper: e.target.value })} className={field} />
            </label>
            <label className="text-xs text-muted-foreground">
              Question no.
              <input type="number" min={1} max={200} required value={form.number} onChange={(e) => setForm({ ...form, number: Number(e.target.value) })} className={field} />
            </label>
            <label className="text-xs text-muted-foreground">
              Marks
              <select value={form.marks} onChange={(e) => setForm({ ...form, marks: Number(e.target.value) })} className={field}>
                <option value={1}>1</option>
                <option value={2}>2</option>
              </select>
            </label>
            <label className="col-span-2 text-xs text-muted-foreground">
              Topic
              <select value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} className={field}>
                {GATE_TOPICS.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <textarea rows={2} maxLength={10_000} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Your note: the trick, or the mistake" aria-label="Note" className="col-span-2 rounded-2xl border border-input bg-transparent px-3.5 py-2 text-sm outline-none focus-visible:border-primary/60" />
            <Button type="submit" className="col-span-2" loading={busy}>
              {!busy && <Plus />} Add
            </Button>
          </form>
        </GlassCard>
      </div>

      <GlassCard className="min-w-0 p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="mr-auto font-semibold tracking-tight">
            Your questions {data && <span className="font-mono text-xs text-muted-foreground">{data.filter((q) => q.status === "solved").length}/{data.length} solved</span>}
          </h2>
          <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter by topic" className={cn(field, "w-52")}>
            <option value="">All topics</option>
            {GATE_TOPICS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        {!shown ? (
          <Skeleton className="h-40 rounded-2xl" />
        ) : shown.length === 0 ? (
          <p className="py-8 text-center font-mono text-sm text-muted-foreground">{"> nothing logged yet."}</p>
        ) : (
          <ul className="space-y-1.5">
            {shown.map((q) => (
              <li key={q.id} className="flex items-start gap-3 rounded-2xl bg-foreground/[0.04] px-3 py-2.5">
                <StatusControl problemId={q.id} server={{ status: q.status, confidence: null }} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    {q.year} {q.paper} · Q{q.number} <span className="text-muted-foreground">· {q.topic} · {q.marks} mark{q.marks > 1 ? "s" : ""}</span>
                  </p>
                  {q.note && <p className="mt-0.5 whitespace-pre-wrap text-xs text-muted-foreground">{q.note}</p>}
                </div>
                <button
                  onClick={() => toast("Delete this question?", { action: { label: "Delete", onClick: () => void api(`/gate/${q.id}`, { method: "DELETE" }).then(() => mutate(), fail) } })}
                  className="rounded-full p-1 text-muted-foreground hover:text-destructive"
                  aria-label={`Delete question ${q.number}`}
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </GlassCard>
    </div>
  );
}

function LibraryView() {
  const { user } = useAuth();
  const tab = useSearchParams().get("tab") === "gate" ? "gate" : "sql";
  if (!user) return null;
  return (
    <div className="space-y-5 pt-2">
      <section>
        <p className="font-mono text-xs text-comment">{"// beyond DSA"}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
          SQL &amp; GATE. <span className="text-gradient">Cover every round.</span>
        </h1>
      </section>
      <nav className="flex gap-1">
        {(
          [
            ["sql", "SQL practice", Database],
            ["gate", "GATE PYQ", GraduationCap],
          ] as const
        ).map(([id, label, Icon]) => (
          <Link key={id} href={`/library?tab=${id}`} replace scroll={false} aria-current={tab === id ? "page" : undefined} className={cn("flex items-center gap-1.5 rounded-full px-4 py-2 text-sm", tab === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
            <Icon className="size-4" /> {label}
          </Link>
        ))}
      </nav>
      {tab === "sql" ? <Sql /> : <Gate />}
    </div>
  );
}

export default function LibraryPage() {
  return (
    <Suspense>
      <LibraryView />
    </Suspense>
  );
}
