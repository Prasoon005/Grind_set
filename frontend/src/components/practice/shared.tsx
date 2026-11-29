"use client";

import { ArrowLeft, Download, Maximize2, Minimize2, Search, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { CodeEditor } from "@/components/editor/code-editor";
import { DifficultyBadge } from "@/components/problems/badges";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { TextSizeControl, useTextSize } from "@/components/ui/split-pane";
import type { EditorLang } from "@/lib/editor/snippets";
import type { ProblemPage } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export const fieldClass =
  "w-full resize-y rounded-2xl border border-input bg-[var(--glass-fill)] px-4 py-3 text-sm outline-none placeholder:text-muted-foreground/55 focus-visible:border-primary/60 focus-visible:ring-4 focus-visible:ring-primary/15";

export function ToolHeader({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <Link href="/practice" className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground" aria-label="Back to practice">
        <ArrowLeft className="size-4" />
      </Link>
      <h1 className="font-mono text-sm">
        <span className="text-function">&gt;</span> {title}
      </h1>
      <span className="ml-auto font-mono text-xs text-muted-foreground">{right}</span>
    </div>
  );
}

export function HowItWorks({ steps }: { steps: string[] }) {
  return (
    <GlassCard className="p-6">
      <p className="mb-4 font-semibold tracking-tight">How it works</p>
      <ol className="space-y-3">
        {steps.map((step, i) => (
          <li key={step} className="flex gap-3 text-sm">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/15 font-mono text-xs text-primary">{i + 1}</span>
            <span className="text-muted-foreground">{step}</span>
          </li>
        ))}
      </ol>
    </GlassCard>
  );
}

export type Picked = { id: string; title: string } | null;

/** Type-to-search a problem from the bank. */
export function ProblemPicker({ value, onChange, placeholder = "Search a problem..." }: { value: Picked; onChange: (p: Picked) => void; placeholder?: string }) {
  const [q, setQ] = useState("");
  const query = q.trim();
  const { data } = useApi<ProblemPage>(!value && query.length >= 2 ? `/problems?q=${encodeURIComponent(query)}&page_size=7` : null);

  if (value)
    return (
      <div className="flex items-center gap-2 rounded-full border border-primary/40 bg-primary/10 py-2 pl-4 pr-2 text-sm">
        <span className="min-w-0 flex-1 truncate">{value.title}</span>
        <button type="button" onClick={() => onChange(null)} className="rounded-full p-1 text-muted-foreground hover:text-foreground" aria-label="Choose another problem">
          <X className="size-3.5" />
        </button>
      </div>
    );

  return (
    <div>
      <label className="flex h-10 items-center gap-2 rounded-full border border-input bg-[var(--glass-fill)] px-4 focus-within:border-primary/60">
        <Search className="size-4 text-muted-foreground" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label="Search a problem" className="h-full w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground/60" />
      </label>
      {query.length >= 2 && data && (
        <ul className="mt-1.5 max-h-64 overflow-y-auto rounded-2xl border border-[var(--glass-border)] p-1">
          {data.items.length === 0 && <li className="px-3 py-3 text-center font-mono text-xs text-muted-foreground">no match</li>}
          {data.items.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => {
                  setQ("");
                  onChange({ id: p.id, title: p.title });
                }}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-foreground/[0.07]"
              >
                <span className="min-w-0 flex-1 truncate">{p.title}</span>
                <DifficultyBadge difficulty={p.difficulty} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export type Code = { language: EditorLang; code: string };

/** Code textarea with language picker; can pull what you last wrote in the editor for this problem. */
export function CodeBox({ label, value, onChange, problemId, rows = 9 }: { label: string; value: Code; onChange: (c: Code) => void; problemId?: string | null; rows?: number }) {
  const [full, setFull] = useState(false);
  const [textSize] = useTextSize();
  function load() {
    const saved = localStorage.getItem(`grindset:code:${problemId ?? "scratch"}:${value.language}`);
    if (saved) onChange({ ...value, code: saved });
    else toast(`No ${value.language} code saved in the editor for this.`);
  }
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <span className="font-mono text-[11px] text-comment">{`// ${label}`}</span>
        <select value={value.language} onChange={(e) => onChange({ ...value, language: e.target.value as EditorLang })} className="ml-auto h-7 rounded-full border border-input bg-[var(--background)] px-2 font-mono text-[11px]" aria-label={`${label} language`}>
          <option value="cpp">C++</option>
          <option value="java">Java</option>
          <option value="python">Python</option>
        </select>
        <Button type="button" variant="ghost" size="sm" onClick={load}>
          <Download /> From editor
        </Button>
        <Button type="button" variant="glass" size="sm" onClick={() => setFull(true)} aria-label={`Open ${label} full screen`}>
          <Maximize2 /> Full screen
        </Button>
      </div>
      <textarea
        value={value.code}
        onChange={(e) => onChange({ ...value, code: e.target.value })}
        onKeyDown={(e) => {
          if (e.key !== "Tab" || e.shiftKey) return;
          e.preventDefault();
          const el = e.currentTarget;
          el.setRangeText("    ", el.selectionStart, el.selectionEnd, "end");
          onChange({ ...value, code: el.value });
        }}
        rows={rows}
        spellCheck={false}
        aria-label={label}
        className={`${fieldClass} font-mono !text-xs`}
      />
      {full &&
        // Portalled: the glass cards' blur would otherwise trap a fixed overlay inside them.
        createPortal(
          <div role="dialog" aria-label={label} className="fixed inset-0 z-50 flex flex-col gap-3 bg-background p-3 sm:p-5">
            <div className="flex items-center gap-2">
              <span className="mr-auto font-mono text-sm">
                <span className="text-function">&gt;</span> {label} <span className="text-muted-foreground">· {value.language}</span>
              </span>
              <TextSizeControl />
              <Button type="button" size="sm" onClick={() => setFull(false)}>
                <Minimize2 /> Done
              </Button>
            </div>
            <div className="glass min-h-0 flex-1 overflow-hidden rounded-3xl">
              <CodeEditor language={value.language} value={value.code} onChange={(code) => onChange({ ...value, code })} fontSize={textSize} />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
