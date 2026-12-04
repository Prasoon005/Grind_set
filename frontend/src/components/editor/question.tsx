"use client";

/** The question beside the editor: statement + sample tests, auto-loaded (CSES) or pasted by the user. */
import "katex/dist/katex.min.css";

import { ClipboardPaste, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { toast } from "sonner";
import { HintLadder } from "@/components/practice/hints";
import { PlatformLink } from "@/components/problems/badges";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { InlineLoader } from "@/components/ui/loaders";
import { api, ApiError } from "@/lib/api";
import type { Example, Problem, Statement, StatementResult } from "@/lib/types";

const field =
  "w-full resize-y rounded-xl border border-input bg-[var(--glass-fill)] px-3 py-2 font-mono text-xs outline-none placeholder:text-muted-foreground/50 focus-visible:border-primary/60 focus-visible:ring-4 focus-visible:ring-primary/15";

function PasteForm({ problemId, initial, onSaved, onClose }: { problemId: string; initial: Statement | null; onSaved: (r: StatementResult) => void; onClose: () => void }) {
  const [body, setBody] = useState(initial?.body ?? "");
  const [examples, setExamples] = useState<Example[]>(initial?.examples.length ? initial.examples : [{ input: "", output: "" }]);
  const [busy, setBusy] = useState(false);

  const edit = (i: number, key: keyof Example, value: string) => setExamples((all) => all.map((e, j) => (j === i ? { ...e, [key]: value } : e)));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api<StatementResult>(`/problems/${problemId}/statement`, {
        method: "PUT",
        body: { body, examples: examples.filter((x) => x.input.trim() || x.output.trim()) },
      });
      onSaved(res);
      onClose();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : "Couldn't save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-muted-foreground">{"Statement (Markdown works)"}</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={9} required maxLength={50_000} className={field} placeholder="Paste the full question: description, input, output, constraints..." />
      </label>
      <p className="text-xs text-muted-foreground">
        Test input is sent to your program as stdin. If the site shows function arguments like <code className="figures">nums = [2,7], target = 9</code>, rewrite them the way your code reads them, e.g. <code className="figures">2 9</code> then <code className="figures">2 7</code>.
      </p>
      {examples.map((ex, i) => (
        <fieldset key={i} className="rounded-2xl bg-foreground/[0.04] p-3">
          <div className="mb-2 flex items-center justify-between">
            <legend className="float-left text-xs font-medium text-muted-foreground">{`Test case ${i + 1}`}</legend>
            <button type="button" onClick={() => setExamples((all) => all.filter((_, j) => j !== i))} className="rounded-full p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label={`Remove test case ${i + 1}`}>
              <Trash2 className="size-3.5" />
            </button>
          </div>
          <div className="grid clear-both gap-2 sm:grid-cols-2">
            <textarea value={ex.input} onChange={(e) => edit(i, "input", e.target.value)} rows={3} spellCheck={false} className={field} placeholder="input" aria-label={`Input ${i + 1}`} />
            <textarea value={ex.output} onChange={(e) => edit(i, "output", e.target.value)} rows={3} spellCheck={false} className={field} placeholder="expected output" aria-label={`Expected output ${i + 1}`} />
          </div>
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="ghost" size="sm" disabled={examples.length >= 10} onClick={() => setExamples((all) => [...all, { input: "", output: "" }])}>
          <Plus /> Add test case
        </Button>
        <span className="ml-auto text-[11px] text-muted-foreground">Only you can see what you paste.</span>
        <Button type="submit" loading={busy} disabled={!body.trim()}>
          Save
        </Button>
      </div>
    </form>
  );
}

export function QuestionPanel({
  problem,
  data,
  loading,
  onChange,
  onRunTests,
  running,
}: {
  problem: Problem;
  data: StatementResult | undefined;
  loading: boolean;
  onChange: (r: StatementResult) => void;
  onRunTests: () => void;
  running: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const statement = data?.statement ?? null;
  const mine = statement?.source === "user";

  async function removeMine() {
    try {
      onChange(await api<StatementResult>(`/problems/${problem.id}/statement`, { method: "DELETE" }));
      toast.success("Your pasted statement was removed");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't remove it");
    }
  }

  if (loading && !data) return <InlineLoader label="loading the question" />;

  return (
    <div className="space-y-4">
      {statement ? (
        <>
          <article className="prose-grind text-sm leading-relaxed [&_.katex-display]:overflow-x-auto [&_h3]:text-sm [&_img]:max-w-full [&_img]:rounded-lg [&_img]:bg-white [&_pre]:text-xs [&_pre_code]:!text-[1em]">
            <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>
              {statement.body}
            </ReactMarkdown>
          </article>
          {/* CSES text already contains its example; pasted cases are listed separately. */}
          {mine &&
            statement.examples.map((ex, i) => (
              <div key={i} className="rounded-2xl bg-foreground/[0.04] p-3 font-mono text-xs">
                <p className="mb-1 text-comment">{`Test case ${i + 1}`}</p>
                <pre className="overflow-x-auto whitespace-pre-wrap">{ex.input}</pre>
                <p className="mb-1 mt-2 text-comment">{"Expected"}</p>
                <pre className="overflow-x-auto whitespace-pre-wrap">{ex.output}</pre>
              </div>
            ))}
          {statement.examples.length > 0 && (
            <Button onClick={onRunTests} loading={running} className="w-full">
              {!running && <Play />} Run {statement.examples.length} sample {statement.examples.length === 1 ? "test" : "tests"}
            </Button>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
              <Pencil /> {mine ? "Edit" : "Use my own text"}
            </Button>
            {mine && (
              <Button variant="ghost" size="sm" onClick={removeMine}>
                <Trash2 /> Remove
              </Button>
            )}
          </div>
          {statement.source === "cses" && statement.source_url && (
            <p className="text-[11px] text-muted-foreground">
              From the{" "}
              <a href={statement.source_url} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
                CSES Problem Set
              </a>{" "}
              by Antti Laaksonen,{" "}
              <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener noreferrer license" className="underline hover:text-foreground">
                CC BY-NC-SA 4.0
              </a>
              . Reformatted for display.
            </p>
          )}
        </>
      ) : (
        <div className="space-y-4 py-4 text-center">
          <p className="text-sm text-muted-foreground">{data?.error ?? "The question isn't saved here yet. Open it, copy it, and paste it once."}</p>
          <div className="flex flex-wrap justify-center gap-2">
            {problem.links.map((l) => (
              <PlatformLink key={l.url} platform={l.platform} url={l.url} />
            ))}
          </div>
          <Button onClick={() => setEditing(true)}>
            <ClipboardPaste /> Paste the question
          </Button>
        </div>
      )}
      <HintLadder key={problem.id} problemId={problem.id} />
      <p className="text-xs font-medium text-muted-foreground">{"Samples only: submit on the platform to run its hidden tests"}</p>

      <Dialog open={editing} onClose={() => setEditing(false)} title="Paste the question" description={problem.title} className="max-w-2xl">
        {/* Start from the user's own text only: an auto-loaded statement isn't copied into private storage. */}
        <PasteForm problemId={problem.id} initial={mine ? statement : null} onSaved={onChange} onClose={() => setEditing(false)} />
      </Dialog>
    </div>
  );
}
