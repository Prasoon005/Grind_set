"use client";

import { Bot, Brain, Lightbulb, Mic, MicOff, Puzzle, RefreshCw, Sparkles, Timer, Trash2, TriangleAlert, Wand2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { useSWRConfig } from "swr";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";
import type { AiStatus, Lang, Note, Structured } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";
import { type SpeechLang, useSpeechRecognition } from "@/lib/voice";

function useRefreshNotes() {
  const { mutate } = useSWRConfig();
  return () => mutate((k) => typeof k === "string" && /\/(notes|mistakes|cheatsheets|ai\/status)/.test(k), undefined, { revalidate: true });
}

/** Little badge saying which engine wrote the structured note. */
export function EngineBadge({ engine }: { engine: string | null }) {
  if (!engine) return null;
  const ai = engine.startsWith("gemini");
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[10px]", ai ? "bg-keyword/15 text-keyword" : "bg-foreground/[0.06] text-muted-foreground")}>
      {ai ? <Sparkles className="size-3" /> : <Bot className="size-3" />}
      {ai ? "AI" : engine === "edited" ? "edited" : "offline"}
    </span>
  );
}

/* ---------------- composer ---------------- */
export function NoteComposer({ problemId, topicSlug, compact = false, onCreated }: { problemId?: string | null; topicSlug?: string | null; compact?: boolean; onCreated?: (n: Note) => void }) {
  const [text, setText] = useState("");
  const [usedVoice, setUsedVoice] = useState(false);
  const [lang, setLang] = useState<SpeechLang>("en-IN");
  const [busy, setBusy] = useState(false);
  const refresh = useRefreshNotes();
  const { data: ai } = useApi<AiStatus>("/ai/status");
  const speech = useSpeechRecognition({
    lang,
    onFinal: (t) => {
      setUsedVoice(true);
      setText((prev) => (prev ? `${prev.trimEnd()} ${t}` : t));
    },
  });

  async function save(convert: boolean) {
    if (!text.trim()) return;
    if (speech.listening) speech.stop();
    setBusy(true);
    try {
      const n = await api<Note>("/notes", {
        method: "POST",
        body: { raw_text: text, problem_id: problemId ?? null, topic_slug: topicSlug ?? null, source: usedVoice ? "voice" : "text", convert },
      });
      setText("");
      setUsedVoice(false);
      void refresh();
      onCreated?.(n);
      toast.success(convert ? (n.engine?.startsWith("gemini") ? "Note converted by AI ✨" : "Note structured (offline mode)") : "Note saved");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't save the note");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2.5">
      <div className={cn("relative rounded-2xl border border-input bg-[var(--glass-fill)] transition-shadow focus-within:border-primary/60 focus-within:ring-4 focus-within:ring-primary/15", speech.listening && "border-destructive/50 ring-4 ring-destructive/10")}>
        <textarea
          value={text + (speech.interim ? (text ? " " : "") + speech.interim : "")}
          onChange={(e) => setText(e.target.value)}
          rows={compact ? 4 : 5}
          placeholder={"Rough note likho ya bolo, Hinglish chalega...\ne.g. \"sorted array hai toh two pointers. galti mat karna: duplicates skip karna\""}
          className="w-full resize-y bg-transparent px-4 py-3 text-sm outline-none placeholder:text-muted-foreground/55"
        />
        <AnimatePresence>
          {speech.listening && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute right-3 top-3 flex items-end gap-0.5" aria-hidden>
              {[0, 1, 2, 3].map((i) => (
                <motion.span key={i} className="w-1 rounded-full bg-destructive" animate={{ height: [4, 14, 6, 12, 4] }} transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.12 }} />
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {speech.error && <p className="text-xs text-destructive">{speech.error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {speech.supported && (
          <>
            <Button type="button" variant={speech.listening ? "destructive" : "glass"} size="sm" onClick={() => (speech.listening ? speech.stop() : speech.start())}>
              {speech.listening ? <MicOff /> : <Mic />} {speech.listening ? "Stop" : "Speak"}
            </Button>
            <select value={lang} onChange={(e) => setLang(e.target.value as SpeechLang)} className="h-8 rounded-full border border-input bg-transparent px-2 font-mono text-[11px] text-muted-foreground" aria-label="Voice language">
              <option value="en-IN">Hinglish (Roman)</option>
              <option value="hi-IN">हिन्दी</option>
              <option value="en-US">English</option>
            </select>
          </>
        )}
        <span className="ml-auto" />
        <Button type="button" variant="ghost" size="sm" disabled={!text.trim() || busy} onClick={() => save(false)}>
          Save as is
        </Button>
        <Button type="button" size="sm" loading={busy} disabled={!text.trim()} onClick={() => save(true)}>
          <Wand2 /> {ai?.enabled ? "Convert with AI" : "Structure it"}
        </Button>
      </div>
      {ai && !ai.enabled && !compact && (
        <p className="font-mono text-[11px] text-comment">{"// offline mode: notes are structured from your own words. Add GEMINI_API_KEY for real AI."}</p>
      )}
    </div>
  );
}

/* ---------------- structured view ---------------- */
function Section({ icon: Icon, title, color, children }: { icon: React.ElementType; title: string; color: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold" style={{ color }}>
        <Icon className="size-3.5" /> {title}
      </p>
      <div className="text-sm leading-relaxed text-foreground/90">{children}</div>
    </div>
  );
}

export function StructuredView({ s }: { s: Structured }) {
  const has = (x?: string) => !!x && x.trim().length > 0;
  return (
    <div className="space-y-3.5">
      {has(s.pehle_kya_socho) && (
        <Section icon={Lightbulb} title="Pehle kya socho" color="var(--syntax-number)">
          {s.pehle_kya_socho}
        </Section>
      )}
      {has(s.pattern) && (
        <Section icon={Puzzle} title="Pattern" color="var(--syntax-keyword)">
          <span className="rounded-md bg-keyword/10 px-2 py-0.5 font-mono text-xs text-keyword">{s.pattern}</span>
        </Section>
      )}
      {(has(s.approach?.brute) || has(s.approach?.better) || has(s.approach?.optimal)) && (
        <Section icon={Brain} title="Approach" color="var(--syntax-function)">
          <div className="space-y-1.5">
            {(["brute", "better", "optimal"] as const).map((k) =>
              has(s.approach[k]) ? (
                <p key={k}>
                  <span className="mr-2 inline-block w-14 font-mono text-[11px] uppercase text-comment">{k}</span>
                  {s.approach[k]}
                </p>
              ) : null,
            )}
          </div>
        </Section>
      )}
      {s.galti_mat_karna?.length > 0 && (
        <Section icon={TriangleAlert} title="Galti mat karna" color="var(--destructive)">
          <ul className="space-y-1">
            {s.galti_mat_karna.map((g, i) => (
              <li key={i} className="flex gap-2">
                <span className="text-destructive">✗</span>
                {g}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {has(s.complexity) && (
        <Section icon={Timer} title="Complexity" color="var(--syntax-string)">
          <span className="font-mono text-xs">{s.complexity}</span>
        </Section>
      )}
      {s.similar?.length > 0 && (
        <Section icon={Sparkles} title="Similar problems" color="var(--muted-foreground)">
          <div className="flex flex-wrap gap-1.5">
            {s.similar.map((x) => (
              <Link key={x} href={`/problems?q=${encodeURIComponent(x)}`} className="rounded-full bg-foreground/[0.05] px-2.5 py-0.5 text-xs hover:text-primary">
                {x}
              </Link>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}

export function NoteCard({ note, showProblem = true }: { note: Note; showProblem?: boolean }) {
  const [view, setView] = useState<"ai" | "raw">(note.structured ? "ai" : "raw");
  const [busy, setBusy] = useState(false);
  const refresh = useRefreshNotes();

  async function reconvert() {
    setBusy(true);
    try {
      await api<Note>(`/notes/${note.id}/convert`, { method: "POST" });
      setView("ai");
      void refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't convert");
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    await api(`/notes/${note.id}`, { method: "DELETE" });
    toast.success("Note deleted");
    void refresh();
  }

  return (
    <motion.article layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }} className="glass rounded-3xl p-5 print:break-inside-avoid">
      <header className="mb-3 flex flex-wrap items-center gap-2">
        {showProblem && note.problem_title && <h3 className="font-semibold tracking-tight">{note.problem_title}</h3>}
        {showProblem && !note.problem_title && <h3 className="font-semibold tracking-tight text-muted-foreground">General note</h3>}
        {note.source === "voice" && (
          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-muted-foreground">
            <Mic className="size-3" /> voice
          </span>
        )}
        <EngineBadge engine={note.structured ? note.engine : null} />
        <div className="ml-auto flex items-center gap-1 print:hidden">
          {note.structured && (
            <div className="flex rounded-full bg-foreground/[0.05] p-0.5 text-[11px]">
              {(["ai", "raw"] as const).map((v) => (
                <button key={v} onClick={() => setView(v)} className={cn("relative rounded-full px-2.5 py-1 transition-colors", view === v ? "text-foreground" : "text-muted-foreground")}>
                  {view === v && <motion.span layoutId={`nv-${note.id}`} className="absolute inset-0 rounded-full bg-[var(--glass-fill-strong)]" />}
                  <span className="relative">{v === "ai" ? "Structured" : "Original"}</span>
                </button>
              ))}
            </div>
          )}
          <button onClick={reconvert} disabled={busy} title={note.structured ? "Convert again" : "Convert"} className="rounded-full p-1.5 text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground">
            <RefreshCw className={cn("size-3.5", busy && "animate-spin")} />
          </button>
          <button onClick={remove} title="Delete" className="rounded-full p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
            <Trash2 className="size-3.5" />
          </button>
        </div>
      </header>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={view} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}>
          {view === "ai" && note.structured ? <StructuredView s={note.structured} /> : <p className="whitespace-pre-wrap text-sm leading-relaxed">{note.raw_text}</p>}
        </motion.div>
      </AnimatePresence>

      {note.code_snippet && <CodeBlock code={note.code_snippet} language={note.code_language} />}
      <p className="mt-3 font-mono text-[10px] text-muted-foreground">{new Date(note.updated_at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
    </motion.article>
  );
}

/** Lightweight syntax-highlighted block (keywords / strings / numbers / comments) for note snippets. */
const KW: Record<string, string[]> = {
  cpp: ["int", "long", "for", "while", "if", "else", "return", "auto", "const", "vector", "using", "namespace", "struct", "class", "void", "bool", "true", "false", "break", "continue", "include"],
  java: ["int", "long", "for", "while", "if", "else", "return", "new", "public", "static", "void", "class", "boolean", "true", "false", "final", "import"],
  python: ["def", "for", "while", "if", "elif", "else", "return", "in", "import", "from", "class", "True", "False", "None", "and", "or", "not", "lambda", "with", "as"],
};
export function CodeBlock({ code, language }: { code: string; language: Lang | null }) {
  const kws = new Set(KW[language ?? "cpp"]);
  const tokens = code.split(/(\/\/[^\n]*|#[^\n]*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b\d+\b|\b[A-Za-z_]\w*\b)/g);
  return (
    <pre className="mt-3 max-h-80 overflow-auto rounded-2xl bg-[#0b1020] p-4 font-mono text-xs leading-relaxed text-[#e6e9f2]">
      {tokens.map((t, i) => {
        if (!t) return null;
        if (/^(\/\/|#)/.test(t) && !(language === "cpp" && t.startsWith("#include"))) return <span key={i} className="italic text-[#637089]">{t}</span>;
        if (/^["']/.test(t)) return <span key={i} className="text-[#a5e075]">{t}</span>;
        if (/^\d+$/.test(t)) return <span key={i} className="text-[#f78c6c]">{t}</span>;
        if (kws.has(t)) return <span key={i} className="text-[#c792ea]">{t}</span>;
        return <span key={i}>{t}</span>;
      })}
    </pre>
  );
}
