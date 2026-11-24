"use client";

import { ArrowRight, Check, GitMerge, Link2, PenLine, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { toast } from "sonner";
import { useSWRConfig } from "swr";
import { FormError } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { api, ApiError } from "@/lib/api";
import { DIFFICULTY, PLATFORMS } from "@/lib/problem-meta";
import type { Difficulty, Problem, ResolvedLink, TopicNode } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

const AddProblemContext = createContext<{ open: (url?: string) => void }>({ open: () => {} });
export const useAddProblem = () => useContext(AddProblemContext);

type Step = { label: string; state: "run" | "ok" | "warn" | "fail"; note?: string };

function TerminalSteps({ steps }: { steps: Step[] }) {
  return (
    <div className="rounded-2xl bg-foreground/[0.04] p-4 font-mono text-xs">
      {steps.map((s, i) => (
        <motion.p key={s.label} initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }} className="leading-6">
          <span className="text-function">&gt;</span> {s.label}{" "}
          {s.state === "run" && <span className="inline-block h-3 w-1.5 translate-y-0.5 animate-blink bg-foreground/70" />}
          {s.state === "ok" && <span className="text-string">ok</span>}
          {s.state === "warn" && <span className="text-number">{s.note}</span>}
          {s.state === "fail" && <span className="text-destructive">{s.note ?? "failed"}</span>}
          {s.state === "ok" && s.note && <span className="text-muted-foreground"> {s.note}</span>}
        </motion.p>
      ))}
    </div>
  );
}

function TopicPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { data } = useApi<TopicNode[]>("/topics");
  const [q, setQ] = useState("");
  const all = useMemo(() => (data ?? []).flatMap((t) => [{ slug: t.slug, name: t.name }, ...t.children.map((c) => ({ slug: c.slug, name: c.name }))]), [data]);
  const shown = q ? all.filter((t) => t.name.toLowerCase().includes(q.toLowerCase())) : all;
  const toggle = (s: string) => onChange(value.includes(s) ? value.filter((x) => x !== s) : [...value, s]);

  return (
    <div className="space-y-2">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter topics..." className="h-9" />
      <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto pr-1">
        {shown.map((t) => {
          const on = value.includes(t.slug);
          return (
            <motion.button
              key={t.slug}
              type="button"
              layout
              whileTap={{ scale: 0.94 }}
              onClick={() => toggle(t.slug)}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors",
                on ? "border-primary/50 bg-primary/15 text-foreground" : "border-[var(--glass-border)] text-muted-foreground hover:text-foreground",
              )}
            >
              {on && <Check className="size-3" />}
              {t.name}
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

function AddProblemDialog({ open, onClose, initialUrl }: { open: boolean; onClose: () => void; initialUrl: string }) {
  const { mutate } = useSWRConfig();
  const [url, setUrl] = useState(initialUrl);
  const [mode, setMode] = useState<"link" | "form">("link");
  const [steps, setSteps] = useState<Step[]>([]);
  const [resolved, setResolved] = useState<ResolvedLink | null>(null);
  const [title, setTitle] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null);
  const [topics, setTopics] = useState<string[]>([]);
  const [answer, setAnswer] = useState("");
  const [merge, setMerge] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function resolve(value: string = url) {
    if (!value.trim()) return;
    setError(null);
    setBusy(true);
    setSteps([{ label: "parsing link...", state: "run" }]);
    try {
      const r = await api<ResolvedLink>("/problems/resolve-link", { method: "POST", body: { url: value } });
      const p = PLATFORMS[r.platform].label;
      const next: Step[] = [{ label: "parsing link...", state: "ok", note: `(${p})` }];
      if (r.existing_id) next.push({ label: "checking your bank...", state: "warn", note: "already here" });
      else {
        next.push({ label: `fetching details from ${p}...`, state: r.autofilled ? "ok" : "warn", note: r.autofilled ? undefined : "fill in manually" });
        next.push(r.duplicate_of ? { label: "checking duplicates...", state: "warn", note: `matches "${r.duplicate_of.title}"` } : { label: "checking duplicates...", state: "ok", note: "none" });
      }
      setSteps(next);
      setResolved(r);
      setTitle(r.title);
      setDifficulty(r.difficulty);
      setTopics(r.topic_slugs);
      setMerge(!!r.duplicate_of);
      setTimeout(() => setMode("form"), 450);
    } catch (err) {
      setSteps([{ label: "parsing link...", state: "fail", note: "unsupported" }]);
      setError(err instanceof ApiError ? err.detail : "Couldn't read that link");
    } finally {
      setBusy(false);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const p = await api<Problem>("/problems", {
        method: "POST",
        body: {
          url: resolved?.url ?? null,
          title,
          difficulty,
          topic_slugs: topics,
          own_answer: answer.trim() || null,
          merge_into: merge && resolved?.duplicate_of ? resolved.duplicate_of.id : null,
        },
      });
      // Refresh every cached list/topic view.
      // (infinite-list keys are prefixed with "$inf$", so match anywhere in the key)
      mutate((key) => typeof key === "string" && /\/(problems|topics|lists)/.test(key), undefined, { revalidate: true });
      toast.success(resolved?.existing_id ? "Saved your answer" : merge && resolved?.duplicate_of ? `Link added to "${p.title}"` : `Added "${p.title}"`);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Couldn't save");
    } finally {
      setBusy(false);
    }
  }

  const existing = !!resolved?.existing_id;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={mode === "link" ? "Add a question" : existing ? "Already in your bank" : "Confirm details"}
      description={mode === "link" ? "Paste a link from LeetCode, Codeforces, GFG, Code360, CSES, InterviewBit, CodeChef..." : undefined}
    >
      <AnimatePresence mode="wait" initial={false}>
        {mode === "link" ? (
          <motion.form
            key="link"
            onSubmit={(e) => {
              e.preventDefault();
              resolve();
            }} className="space-y-4" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }}>
            <label className="glass flex h-12 items-center gap-2 rounded-2xl px-4 focus-within:ring-4 focus-within:ring-primary/15">
              <Link2 className="size-4 text-muted-foreground" />
              <input
                autoFocus
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onPaste={(e) => {
                  const v = e.clipboardData.getData("text").trim();
                  if (!v) return;
                  e.preventDefault();
                  setUrl(v);
                  resolve(v);
                }}
                placeholder="https://leetcode.com/problems/two-sum/"
                className="h-full w-full bg-transparent font-mono text-sm outline-none placeholder:text-muted-foreground/50"
              />
            </label>
            {steps.length > 0 && <TerminalSteps steps={steps} />}
            <FormError message={error} />
            <div className="flex items-center justify-between gap-2">
              <button type="button" onClick={() => setMode("form")} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
                <PenLine className="size-3.5" /> No link? Add manually
              </button>
              <Button type="submit" loading={busy} disabled={!url.trim()}>
                Fetch <ArrowRight />
              </Button>
            </div>
          </motion.form>
        ) : (
          <motion.form key="form" onSubmit={save} className="space-y-4" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }}>
            {resolved && (
              <div className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
                <span className="size-2 rounded-full" style={{ background: PLATFORMS[resolved.platform].color }} />
                <span className="truncate">{resolved.url}</span>
              </div>
            )}

            {existing ? (
              <p className="rounded-xl border border-function/30 bg-function/10 px-3.5 py-2.5 text-sm">
                <span className="font-medium">{resolved?.title}</span> is already in the bank. You can still save your own answer for it.
              </p>
            ) : (
              <>
                {resolved?.duplicate_of && (
                  <button
                    type="button"
                    onClick={() => setMerge((m) => !m)}
                    className={cn(
                      "flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left text-sm transition-colors",
                      merge ? "border-keyword/40 bg-keyword/10" : "border-[var(--glass-border)]",
                    )}
                  >
                    <GitMerge className="mt-0.5 size-4 shrink-0 text-keyword" />
                    <span>
                      Same problem as <span className="font-medium">{resolved.duplicate_of.title}</span>?
                      <span className="block text-xs text-muted-foreground">
                        {merge ? "Yes: this link gets added to it, so it shows once with both links." : "No: keep it as a separate problem."}
                      </span>
                    </span>
                    <span className={cn("ml-auto mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border", merge && "border-keyword bg-keyword text-white")}>
                      {merge && <Check className="size-3.5" />}
                    </span>
                  </button>
                )}
                {!(merge && resolved?.duplicate_of) && (
                  <>
                    <Field label="Title" htmlFor="title">
                      <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} required />
                    </Field>
                    <div className="space-y-1.5">
                      <span className="text-sm font-medium">Difficulty</span>
                      <div className="flex gap-2">
                        {(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setDifficulty(difficulty === d ? null : d)}
                            className={cn(
                              "flex-1 rounded-xl border px-3 py-2 text-sm transition-all",
                              difficulty === d ? DIFFICULTY[d].className : "border-[var(--glass-border)] text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {DIFFICULTY[d].label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <span className="text-sm font-medium">Topics</span>
                      <TopicPicker value={topics} onChange={setTopics} />
                    </div>
                  </>
                )}
              </>
            )}

            <Field label="Your answer (optional)" htmlFor="answer">
              <textarea
                id="answer"
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                rows={4}
                placeholder="// approach, code, or anything you want to remember"
                className="w-full resize-y rounded-xl border border-input bg-[var(--glass-fill)] px-4 py-3 font-mono text-sm outline-none placeholder:text-muted-foreground/60 focus-visible:border-primary/60 focus-visible:ring-4 focus-visible:ring-primary/15"
              />
            </Field>
            <FormError message={error} />
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setMode("link");
                  setSteps([]);
                  setResolved(null);
                }}
                className="text-sm text-muted-foreground hover:text-foreground"
              >
                ← Back
              </button>
              <Button type="submit" loading={busy} disabled={!existing && !(merge && resolved?.duplicate_of) && title.trim().length < 2}>
                {existing ? "Save answer" : merge && resolved?.duplicate_of ? "Add link" : "Add question"}
              </Button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </Dialog>
  );
}

export function AddProblemProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ open: boolean; url: string; key: number }>({ open: false, url: "", key: 0 });
  const open = useCallback((url = "") => setState((s) => ({ open: true, url, key: s.key + 1 })), []);
  const close = useCallback(() => setState((s) => ({ ...s, open: false })), []);
  return (
    <AddProblemContext.Provider value={{ open }}>
      {children}
      {/* key remounts the dialog so every open starts fresh */}
      <AddProblemDialog key={state.key} open={state.open} onClose={close} initialUrl={state.url} />
    </AddProblemContext.Provider>
  );
}

export function AddProblemButton({ className }: { className?: string }) {
  const { open } = useAddProblem();
  return (
    <Button onClick={() => open()} className={className}>
      <X className="rotate-45" /> Add question
    </Button>
  );
}
