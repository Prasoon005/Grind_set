"use client";

import type { OnMount } from "@monaco-editor/react";
import { ArrowLeft, BookMarked, FileText, History, Maximize2, Minimize2, NotebookPen, Play, RotateCcw, Square, Terminal, Timer } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CodeEditor, setVaultTemplates } from "@/components/editor/code-editor";
import { ReplayDialog, TemplatesDialog } from "@/components/editor/editor-dialogs";
import { Pomodoro } from "@/components/editor/pomodoro";
import { QuestionPanel } from "@/components/editor/question";
import { RunPanel, type TestRun, TestResults } from "@/components/editor/run-panel";
import { NoteCard, NoteComposer } from "@/components/notes/notes";
import { DifficultyBadge, PlatformLink } from "@/components/problems/badges";
import { useRemember } from "@/components/layout/shortcuts";
import { useElapsed } from "@/components/tracking/timer-pill";
import { StatusControl } from "@/components/tracking/status-control";
import { Button } from "@/components/ui/button";
import { SplitPane, TEXT_SIZE, TextSizeControl, useTextSize } from "@/components/ui/split-pane";
import { startAmbience, stopAmbience } from "@/lib/ambience";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { BOILERPLATE, type EditorLang } from "@/lib/editor/snippets";
import { formatDuration, useTimer } from "@/lib/tracking";
import type { CodeTemplate, Mistake, Note, Problem, RunResult, StatementResult } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

const LANGS: { id: EditorLang; label: string }[] = [
  { id: "cpp", label: "C++" },
  { id: "java", label: "Java" },
  { id: "python", label: "Python" },
];
const LANG_KEY = "grindset:editor-lang";
const codeKey = (pid: string | null, lang: EditorLang) => `grindset:code:${pid ?? "scratch"}:${lang}`;

function loadCode(pid: string | null, lang: EditorLang) {
  if (typeof window === "undefined") return BOILERPLATE[lang];
  return localStorage.getItem(codeKey(pid, lang)) ?? BOILERPLATE[lang];
}

/** Buffers editor snapshots (every 5 s when the code changed) and uploads them for solve replay. */
function useSnapshots(problemId: string | null, language: EditorLang, code: string) {
  const buffer = useRef<{ code: string; offset_ms: number }[]>([]);
  const last = useRef<string>("");
  const started = useRef<number>(0);
  const codeRef = useRef(code);
  useEffect(() => {
    codeRef.current = code;
  }, [code]);

  const flush = useCallback(() => {
    if (!problemId || buffer.current.length === 0) return;
    const items = buffer.current.splice(0, 60);
    void api("/snapshots", { method: "POST", body: { problem_id: problemId, language, items } }).catch(() => {});
  }, [problemId, language]);

  useEffect(() => {
    if (!problemId) return;
    started.current = Date.now();
    last.current = codeRef.current;
    const tick = setInterval(() => {
      if (codeRef.current !== last.current) {
        last.current = codeRef.current;
        buffer.current.push({ code: codeRef.current, offset_ms: Date.now() - started.current });
      }
      if (buffer.current.length >= 6) flush();
    }, 5000);
    const upload = setInterval(flush, 30000);
    return () => {
      clearInterval(tick);
      clearInterval(upload);
      flush();
    };
  }, [problemId, flush]);
}

function Workspace() {
  const params = useSearchParams();
  const problemId = params.get("problem");
  const { user } = useAuth();
  const { data: problem } = useApi<Problem>(problemId ? `/problems/${problemId}` : null);
  const { data: templates } = useApi<CodeTemplate[]>("/templates");
  const { data: notes } = useApi<Note[]>(problemId ? `/notes?problem_id=${problemId}` : null);
  const { data: mistakes, mutate: mutateMistakes } = useApi<Mistake[]>(problemId ? `/mistakes?problem_id=${problemId}` : null);
  const {
    data: statement,
    isLoading: loadingStatement,
    mutate: mutateStatement,
  } = useApi<StatementResult>(problemId ? `/problems/${problemId}/statement` : null, { keepPreviousData: false });
  const examples = statement?.statement?.examples;
  const [tests, setTests] = useState<TestRun | null>(null);
  const [textSize] = useTextSize();
  useRemember(user?.id, problem);
  const { timer, start, stop } = useTimer();
  const running = !!problemId && timer?.problem_id === problemId;
  const elapsed = useElapsed(running ? timer?.started_at : null);

  const [lang, setLang] = useState<EditorLang>(() => (typeof window !== "undefined" && (localStorage.getItem(LANG_KEY) as EditorLang)) || "cpp");
  const [code, setCode] = useState(() => loadCode(problemId, lang));
  const [stdin, setStdin] = useState("");
  const [expected, setExpected] = useState("");
  const [result, setResult] = useState<RunResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"question" | "run" | "notes" | "history">(() => {
    if (typeof window === "undefined" || !problemId) return "run";
    const t = sessionStorage.getItem("grindset:editor-tab");
    sessionStorage.removeItem("grindset:editor-tab");
    return t === "notes" ? "notes" : "question";
  });
  const [focus, setFocus] = useState(params.get("focus") === "1");
  const [showTemplates, setShowTemplates] = useState(false);
  const [showReplay, setShowReplay] = useState(false);
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const focusId = useRef<string | null>(null);

  // Problem / language switch: load that buffer.
  const [loadedFor, setLoadedFor] = useState(`${problemId}:${lang}`);
  if (loadedFor !== `${problemId}:${lang}`) {
    setLoadedFor(`${problemId}:${lang}`);
    setCode(loadCode(problemId, lang));
    setResult(null);
    setTests(null);
  }

  useEffect(() => {
    localStorage.setItem(codeKey(problemId, lang), code);
  }, [code, problemId, lang]);
  useEffect(() => {
    localStorage.setItem(LANG_KEY, lang);
  }, [lang]);
  useEffect(() => {
    if (templates) setVaultTemplates(templates.map((t) => ({ ...t, language: t.language as EditorLang })));
  }, [templates]);
  useSnapshots(problemId, lang, code);

  const runTests = useCallback(async () => {
    if (!examples?.length) return;
    const src = editorRef.current?.getValue() ?? code;
    setBusy(true);
    setTab("run");
    setResult(null);
    const results: RunResult[] = [];
    try {
      for (const [index, ex] of examples.entries()) {
        setTests({ index, total: examples.length, results: [...results] });
        const r = await api<RunResult>("/code/run", { method: "POST", body: { language: lang, code: src, stdin: ex.input, expected: ex.output.trim() ? ex.output : null, problem_id: problemId } });
        results.push(r);
        if (r.mistake) void mutateMistakes();
        if (r.compile_output && !r.accepted) break; // it won't compile for the other tests either
      }
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't run the tests");
    } finally {
      setTests(results.length ? { index: results.length, total: examples.length, results } : null);
      setBusy(false);
    }
  }, [examples, code, lang, problemId, mutateMistakes]);

  const run = useCallback(async () => {
    const src = editorRef.current?.getValue() ?? code;
    setBusy(true);
    setTab("run");
    setTests(null);
    try {
      const r = await api<RunResult>("/code/run", { method: "POST", body: { language: lang, code: src, stdin, expected: expected.trim() ? expected : null, problem_id: problemId } });
      setResult(r);
      if (r.mistake) void mutateMistakes();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't run the code");
    } finally {
      setBusy(false);
    }
  }, [code, lang, stdin, expected, problemId, mutateMistakes]);

  // Header Run / Ctrl+Enter: custom input if the user typed any, else the sample tests.
  const runDefault = examples?.length && !stdin.trim() && !expected.trim() ? runTests : run;
  const runRef = useRef(runDefault);
  useEffect(() => {
    runRef.current = runDefault;
  }, [runDefault]);

  const onMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => void runRef.current());
    editor.focus();
  };

  const insert = (snippet: string) => {
    const ed = editorRef.current;
    if (!ed) return;
    const sel = ed.getSelection();
    if (sel) ed.executeEdits("template", [{ range: sel, text: snippet, forceMoveMarkers: true }]);
    ed.focus();
  };

  async function toggleFocus() {
    const next = !focus;
    setFocus(next);
    if (user?.settings.music_on_focus) {
      if (next) startAmbience();
      else stopAmbience();
    }
    try {
      if (next) {
        await document.documentElement.requestFullscreen?.();
        const f = await api<{ id: string }>("/focus/start", { method: "POST", body: { planned_minutes: 25 } });
        focusId.current = f.id;
      } else {
        if (document.fullscreenElement) await document.exitFullscreen();
        if (focusId.current) void api(`/focus/${focusId.current}/stop`, { method: "POST", body: {} });
        focusId.current = null;
      }
    } catch {
      /* fullscreen can be refused; focus layout still works */
    }
  }
  useEffect(() => {
    const onFs = () => !document.fullscreenElement && setFocus((f) => (f ? false : f));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  if (!user) return null;

  const header = (
    <div className="flex flex-wrap items-center gap-2">
      {!focus && (
        <Link href={problem ? "/problems" : "/topics"} className="rounded-full p-2 text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground" aria-label="Back">
          <ArrowLeft className="size-4" />
        </Link>
      )}
      {problem ? (
        <div className="flex min-w-0 items-center gap-2">
          <StatusControl problemId={problem.id} server={problem} size="lg" />
          <h1 className="truncate text-lg font-semibold tracking-tight">{problem.title}</h1>
          <DifficultyBadge difficulty={problem.difficulty} rating={problem.rating} />
          <div className="hidden gap-1.5 lg:flex">
            {problem.links.slice(0, 2).map((l) => (
              <PlatformLink key={l.url} platform={l.platform} url={l.url} />
            ))}
          </div>
        </div>
      ) : (
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Scratchpad</h1>
          <p className="font-mono text-[11px] text-muted-foreground">
            {"// open a problem's drawer → \"Open in editor\" to track runs, notes and replay"}
          </p>
        </div>
      )}

      <div className="ml-auto flex flex-wrap items-center gap-2">
        {focus && <Pomodoro onPomodoro={(n) => focusId.current && void api(`/focus/${focusId.current}/stop`, { method: "POST", body: { completed_pomodoros: n } }).catch(() => {})} />}
        {problemId &&
          (running ? (
            <Button size="sm" variant="glass" onClick={() => stop()} title="Stop solve timer">
              <Square /> <span className="font-mono tabular-nums">{formatDuration(elapsed, true)}</span>
            </Button>
          ) : (
            <Button size="sm" variant="glass" onClick={() => start(problemId)} title="Start solve timer">
              <Timer /> Timer
            </Button>
          ))}
        <div className="flex rounded-full bg-foreground/[0.05] p-0.5">
          {LANGS.map((l) => (
            <button key={l.id} onClick={() => setLang(l.id)} className={cn("relative rounded-full px-3 py-1 text-xs transition-colors", lang === l.id ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              {lang === l.id && <motion.span layoutId="lang-pill" className="absolute inset-0 rounded-full bg-primary" transition={{ type: "spring", stiffness: 450, damping: 34 }} />}
              <span className="relative">{l.label}</span>
            </button>
          ))}
        </div>
        <TextSizeControl />
        <Button size="sm" variant="ghost" onClick={() => setShowTemplates(true)} title="Template vault">
          <BookMarked /> <span className="hidden sm:inline">Templates</span>
        </Button>
        {problemId && (
          <Button size="sm" variant="ghost" onClick={() => setShowReplay(true)} title="Solve replay">
            <History /> <span className="hidden sm:inline">Replay</span>
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={toggleFocus} title={focus ? "Exit focus mode" : "Focus mode"}>
          {focus ? <Minimize2 /> : <Maximize2 />}
        </Button>
        <Button size="sm" onClick={runDefault} loading={busy}>
          {!busy && <Play />} Run
        </Button>
      </div>
    </div>
  );

  const editorCard = (
    <div className="glass relative min-h-0 overflow-hidden rounded-3xl">
      <CodeEditor language={lang} value={code} onChange={setCode} onMount={onMount} fontSize={textSize} />
      <button
        onClick={() => {
          setCode(BOILERPLATE[lang]);
          toast("Reset to boilerplate", { action: { label: "Undo", onClick: () => setCode(code) } });
        }}
        className="absolute bottom-3 right-3 rounded-full bg-[var(--glass-fill-strong)] p-2 text-muted-foreground opacity-60 hover:opacity-100"
        title="Reset to boilerplate"
      >
        <RotateCcw className="size-3.5" />
      </button>
    </div>
  );

  const side = (
    <div className="glass flex min-h-0 flex-col overflow-hidden rounded-3xl">
      <div className="flex gap-1 border-b p-1.5">
        {(
          [
            ...(problemId ? ([["question", "Question", FileText]] as const) : []),
            ["run", "Run", Terminal],
            ["notes", "Notes", NotebookPen],
            ["history", "Mistakes", History],
          ] as const
        ).map(([id, label, Icon]) => (
          <button key={id} onClick={() => setTab(id)} disabled={id !== "run" && !problemId} className={cn("relative flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs transition-colors disabled:opacity-40", tab === id ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
            {tab === id && <motion.span layoutId="side-tab" className="absolute inset-0 rounded-xl bg-foreground/[0.07]" transition={{ type: "spring", stiffness: 450, damping: 34 }} />}
            <Icon className="relative size-3.5" />
            <span className="relative">{label}</span>
            {id === "notes" && notes?.length ? <span className="relative font-mono text-[10px] opacity-60">{notes.length}</span> : null}
            {id === "history" && mistakes?.length ? <span className="relative font-mono text-[10px] text-number">{mistakes.length}</span> : null}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {/* The text-size control scales the question and results too. */}
        <div style={{ zoom: textSize / TEXT_SIZE.initial }}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={tab} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }} transition={{ duration: 0.16 }}>
            {tab === "question" && problem && (
              <QuestionPanel
                problem={problem}
                data={statement}
                loading={loadingStatement}
                onChange={(r) => {
                  setTests(null);
                  void mutateStatement(r, { revalidate: false });
                }}
                onRunTests={runTests}
                running={busy}
              />
            )}
            {tab === "run" && (
              <div className="space-y-4">
                <RunPanel stdin={stdin} setStdin={setStdin} expected={expected} setExpected={setExpected} running={busy && !tests} result={result} onRun={run} />
                {tests && examples && <TestResults run={tests} examples={examples} running={busy} />}
              </div>
            )}
            {tab === "notes" && problemId && (
              <div className="space-y-4">
                <NoteComposer problemId={problemId} compact />
                {notes?.map((n) => (
                  <NoteCard key={n.id} note={n} showProblem={false} />
                ))}
              </div>
            )}
            {tab === "history" && problemId && (
              <div className="space-y-2">
                {mistakes?.length === 0 && <p className="py-6 text-center font-mono text-xs text-muted-foreground">{"// no mistakes logged for this problem. nice."}</p>}
                {mistakes?.map((m) => (
                  <div key={m.id} className="rounded-2xl bg-foreground/[0.04] p-3 text-sm">
                    <p className="mb-1 font-mono text-[11px] text-number">
                      {m.category.replaceAll("_", " ")} · {m.source}
                    </p>
                    {m.description}
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
        </div>
      </div>
    </div>
  );

  const panes = (
    <SplitPane
      key={problemId ? "problem" : "scratch"}
      storageKey={problemId ? "editor" : "scratch"}
      initial={problemId ? 40 : 66}
      left={problemId ? side : editorCard}
      right={problemId ? editorCard : side}
      className="flex-1"
    />
  );

  return (
    <>
      {focus ? (
        <div className="fixed inset-0 z-50 flex flex-col gap-3 bg-background/95 p-3 backdrop-blur-xl sm:p-5">
          {header}
          {panes}
        </div>
      ) : (
        <div className="flex h-[calc(100dvh-5.5rem)] flex-col gap-3 pb-3">
          {header}
          {panes}
        </div>
      )}
      <TemplatesDialog open={showTemplates} onClose={() => setShowTemplates(false)} language={lang} onInsert={insert} />
      {problemId && <ReplayDialog open={showReplay} onClose={() => setShowReplay(false)} problemId={problemId} />}
    </>
  );
}

export default function EditorPage() {
  return (
    <Suspense>
      <Workspace />
    </Suspense>
  );
}
