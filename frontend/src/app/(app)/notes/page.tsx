"use client";

import { FileDown, Layers, NotebookPen, ScrollText, Search, TriangleAlert, Wand2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { toast } from "sonner";
import { EngineBadge, NoteCard, NoteComposer } from "@/components/notes/notes";
import { ProgressBar } from "@/components/problems/progress-ring";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { Skeleton } from "@/components/ui/loaders";
import { PopoverSelect } from "@/components/ui/popover-select";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { CheatSheet, Mistake, MistakeCategory, MistakeStats, Note, TopicNode } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

const CATS: { id: MistakeCategory; label: string; color: string }[] = [
  { id: "off_by_one", label: "Off-by-one", color: "var(--syntax-function)" },
  { id: "overflow", label: "Overflow", color: "var(--syntax-number)" },
  { id: "edge_case", label: "Edge case", color: "var(--syntax-keyword)" },
  { id: "wrong_pattern", label: "Wrong pattern", color: "var(--syntax-string)" },
  { id: "tle", label: "TLE", color: "var(--destructive)" },
  { id: "other", label: "Other", color: "var(--muted-foreground)" },
];

function NotesTab() {
  const params = useSearchParams();
  const [q, setQ] = useState("");
  const { data: notes } = useApi<Note[]>(`/notes${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`);
  const problemFilter = params.get("problem");
  const shown = problemFilter ? notes?.filter((n) => n.problem_id === problemFilter) : notes;

  return (
    <div className="space-y-5">
      <GlassCard className="p-5 print:hidden">
        <p className="mb-3 flex items-center gap-2 text-sm font-medium">
          <NotebookPen className="size-4 text-primary" /> Quick note
        </p>
        <NoteComposer />
      </GlassCard>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <label className="glass flex h-10 flex-1 items-center gap-2 rounded-full px-4">
          <Search className="size-4 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your notes..." className="h-full w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground/60" />
        </label>
        <Button variant="glass" onClick={() => window.print()} disabled={!shown?.length}>
          <FileDown /> Export PDF
        </Button>
      </div>
      {!notes ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-48 rounded-3xl" />
          ))}
        </div>
      ) : shown?.length === 0 ? (
        <p className="py-10 text-center font-mono text-sm text-muted-foreground">
          <span className="text-function">&gt;</span> no notes yet. Write one above, or open a problem in the editor → Notes.
        </p>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3 print:block print:space-y-4">
          <AnimatePresence>
            {shown?.map((n) => (
              <NoteCard key={n.id} note={n} />
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

function MistakesTab() {
  const [cat, setCat] = useState<MistakeCategory | null>(null);
  const { data: stats } = useApi<MistakeStats>("/mistakes/stats");
  const { data: list } = useApi<Mistake[]>(`/mistakes${cat ? `?category=${cat}` : ""}`);
  const max = Math.max(1, ...Object.values(stats?.by_category ?? { x: 0 }));

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
      <div className="space-y-4">
        <GlassCard className="p-5">
          <p className="mb-1 text-sm text-muted-foreground">Mistakes logged</p>
          <p className="font-mono text-4xl font-semibold">{stats?.total ?? 0}</p>
          <div className="mt-4 space-y-2.5">
            {CATS.map((c) => (
              <button key={c.id} onClick={() => setCat(cat === c.id ? null : c.id)} className={cn("block w-full rounded-xl p-1.5 text-left transition-colors", cat === c.id ? "bg-foreground/[0.07]" : "hover:bg-foreground/[0.04]")}>
                <div className="mb-1 flex justify-between font-mono text-xs">
                  <span style={{ color: c.color }}>{c.label}</span>
                  <span className="text-muted-foreground">{stats?.by_category[c.id] ?? 0}</span>
                </div>
                <ProgressBar value={stats?.by_category[c.id] ?? 0} total={max} color={c.color} />
              </button>
            ))}
          </div>
        </GlassCard>
        {stats && stats.top_problems.length > 0 && (
          <GlassCard className="p-5">
            <p className="mb-3 text-sm text-muted-foreground">Most mistakes on</p>
            <ul className="space-y-1.5 text-sm">
              {stats.top_problems.map((p) => (
                <li key={p.id} className="flex justify-between gap-2">
                  <a href={`/editor?problem=${p.id}`} className="truncate hover:text-primary">
                    {p.title}
                  </a>
                  <span className="font-mono text-xs text-number">{p.count}</span>
                </li>
              ))}
            </ul>
          </GlassCard>
        )}
      </div>
      <div className="space-y-2">
        <p className="font-mono text-[11px] text-comment">{`// from the "mistakes to avoid" in your notes and failed runs in the editor${cat ? ` · ${cat.replaceAll("_", " ")}` : ""}`}</p>
        {list?.length === 0 && <p className="py-10 text-center font-mono text-sm text-muted-foreground">{"> clean sheet. no mistakes here."}</p>}
        <AnimatePresence initial={false}>
          {list?.map((m, i) => {
            const c = CATS.find((x) => x.id === m.category)!;
            return (
              <motion.div key={m.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 10) * 0.02 } }} exit={{ opacity: 0 }} className="glass flex gap-3 rounded-2xl p-4">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" style={{ color: c.color }} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm">{m.description}</p>
                  <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                    <span style={{ color: c.color }}>{c.label}</span> · {m.source === "auto" ? "failed run" : m.source === "note" ? "from note" : "manual"}
                    {m.problem_title ? ` · ${m.problem_title}` : ""}
                  </p>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}

function CheatSheetsTab() {
  const { data: topics } = useApi<TopicNode[]>("/topics");
  const [topic, setTopic] = useState<string | null>(null);
  const { data: sheet, mutate, isLoading } = useApi<CheatSheet | null>(topic ? `/cheatsheets/${topic}` : null);
  const [busy, setBusy] = useState(false);
  const options = useMemo(() => (topics ?? []).flatMap((t) => [{ value: t.slug, label: t.name }, ...t.children.map((c) => ({ value: c.slug, label: `  ${t.name} › ${c.name}` }))]), [topics]);

  async function generate() {
    if (!topic) return;
    setBusy(true);
    try {
      await mutate(await api<CheatSheet>(`/cheatsheets/${topic}`, { method: "POST" }), { revalidate: false });
      toast.success("Cheat sheet ready");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't generate");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <PopoverSelect className="w-72" value={topic} onChange={setTopic} options={options} placeholder="Pick a topic" searchable icon={<Layers className="size-3.5 shrink-0" />} />
        <Button onClick={generate} loading={busy} disabled={!topic}>
          <Wand2 /> {sheet ? "Regenerate" : "Generate from my notes"}
        </Button>
        {sheet && (
          <Button variant="glass" onClick={() => window.print()}>
            <FileDown /> Export PDF
          </Button>
        )}
      </div>
      {!topic ? (
        <p className="py-10 text-center font-mono text-sm text-muted-foreground">
          <span className="text-function">&gt;</span> pick a topic: all your notes on its problems become one revision page.
        </p>
      ) : isLoading ? (
        <Skeleton className="h-80 rounded-3xl" />
      ) : sheet ? (
        <GlassCard className="p-6 sm:p-8">
          <div className="mb-4 flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
            <ScrollText className="size-3.5" /> {sheet.note_count} notes · {new Date(sheet.updated_at).toLocaleDateString()}
            <EngineBadge engine={sheet.engine} />
          </div>
          <article className="prose-grind">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{sheet.content_md}</ReactMarkdown>
          </article>
        </GlassCard>
      ) : (
        <p className="py-10 text-center font-mono text-sm text-muted-foreground">{"> no cheat sheet for this topic yet. hit generate."}</p>
      )}
    </div>
  );
}

const TABS = [
  ["notes", "Notes", NotebookPen],
  ["mistakes", "Mistake journal", TriangleAlert],
  ["sheets", "Cheat sheets", ScrollText],
] as const;

function NotesView() {
  const { user } = useAuth();
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("notes");
  if (!user) return null;
  return (
    <div className="space-y-6 pt-2">
      <section className="print:hidden">
        <p className="font-mono text-xs text-comment">{"// notes that actually stick"}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
          Notes. <span className="text-gradient">Make each mistake only once.</span>
        </h1>
      </section>
      <div className="flex gap-1 overflow-x-auto print:hidden">
        {TABS.map(([id, label, Icon]) => (
          <button key={id} onClick={() => setTab(id)} className={cn("relative flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-sm transition-colors sm:px-4", tab === id ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
            {tab === id && <motion.span layoutId="notes-tab" className="absolute inset-0 rounded-full bg-primary shadow-[0_6px_24px_-6px_var(--primary)]" transition={{ type: "spring", stiffness: 450, damping: 36 }} />}
            <Icon className="relative size-4" />
            <span className="relative">{label}</span>
          </button>
        ))}
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>
          {tab === "notes" && <NotesTab />}
          {tab === "mistakes" && <MistakesTab />}
          {tab === "sheets" && <CheatSheetsTab />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export default function NotesPage() {
  return (
    <Suspense>
      <NotesView />
    </Suspense>
  );
}
