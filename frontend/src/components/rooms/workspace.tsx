"use client";

/**
 * Code inside a Focus Room. Solve here, share your editor live when you choose to, and watch a friend's
 * (read only) side by side. Same saved code as the main editor for this problem.
 */
import type { OnMount } from "@monaco-editor/react";
import { Code2, Eye, Maximize2, Minimize2, MonitorUp, Play, Radio, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { CodeEditor } from "@/components/editor/code-editor";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { InlineLoader } from "@/components/ui/loaders";
import { SplitPane, TextSizeControl, useTextSize } from "@/components/ui/split-pane";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ping } from "@/lib/feedback";
import { BOILERPLATE, type EditorLang } from "@/lib/editor/snippets";
import type { Room, RunResult, SharedCode } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

const PUSH_EVERY = 700;
const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.detail : "Something went wrong");
const select = "h-8 rounded-full border border-input bg-[var(--background)] px-2 text-xs";

/** Read-only view of a friend's editor that follows the line they're on. */
function Watching({ roomId, memberId, textSize, onClose }: { roomId: string; memberId: string; textSize: number; onClose: () => void }) {
  const { data, error } = useApi<SharedCode>(`/rooms/${roomId}/code/${memberId}`, { refreshInterval: 2000, revalidateOnMount: true, keepPreviousData: false, shouldRetryOnError: false });
  const editor = useRef<Parameters<OnMount>[0] | null>(null);
  const line = data?.line;
  const version = data?.version;

  useEffect(() => {
    if (!editor.current || !line) return;
    editor.current.setPosition({ lineNumber: line, column: 1 });
    editor.current.revealLineInCenterIfOutsideViewport(line);
  }, [line, version]);

  return (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-primary/40 bg-[#0b1020]">
      <header className="flex items-center gap-2 border-b border-white/10 px-3 py-1.5 text-xs text-[#e6e9f2]">
        <Eye className="size-3.5 text-primary" />
        <span className="mr-auto truncate">
          {error ? "Sharing ended" : data ? `${data.name}'s code · ${data.language} · line ${data.line}` : "Connecting..."}
        </span>
        <span className="font-mono text-[10px] text-[#8b93a7]">view only</span>
        <button onClick={onClose} className="rounded-full p-1 hover:bg-white/10" aria-label="Stop watching">
          <X className="size-3.5" />
        </button>
      </header>
      <div className="min-h-0 flex-1">
        {error ? (
          <p className="p-6 text-center font-mono text-xs text-[#8b93a7]">{"> they stopped sharing."}</p>
        ) : data ? (
          <CodeEditor
            language={data.language}
            value={data.code}
            readOnly
            fontSize={textSize}
            onMount={(ed) => {
              editor.current = ed;
            }}
          />
        ) : (
          <div className="p-4">
            <InlineLoader label="loading their editor" />
          </div>
        )}
      </div>
    </section>
  );
}

export function RoomWorkspace({ room, onRoom }: { room: Room; onRoom: (r: Room) => void }) {
  const { user } = useAuth();
  const [textSize] = useTextSize();
  const problemId = room.problem?.id ?? null;
  const me = room.members.find((m) => m.user_id === user?.id);
  const sharing = !!me?.sharing;
  const others = room.members.filter((m) => m.user_id !== user?.id);

  const [lang, setLang] = useState<EditorLang>(() => (localStorage.getItem("grindset:editor-lang") as EditorLang) || "cpp");
  const key = `grindset:code:${problemId ?? "scratch"}:${lang}`;
  const [code, setCode] = useState(() => localStorage.getItem(key) ?? BOILERPLATE[lang]);
  const [loadedFor, setLoadedFor] = useState(key);
  if (loadedFor !== key) {
    setLoadedFor(key);
    setCode(localStorage.getItem(key) ?? BOILERPLATE[lang]);
  }
  useEffect(() => {
    localStorage.setItem(key, code);
  }, [code, key]);

  const [line, setLine] = useState(1);
  const [full, setFull] = useState(false);
  const [watching, setWatching] = useState<string | null>(null);
  const [stdin, setStdin] = useState("");
  const [result, setResult] = useState<RunResult | null>(null);
  const [running, setRunning] = useState(false);

  const act = useCallback(
    async (path: string, method: string, body: unknown) => {
      try {
        onRoom(await api<Room>(`/rooms/${room.id}${path}`, { method, body }));
      } catch (e) {
        fail(e);
      }
    },
    [room.id, onRoom],
  );

  // While sharing, send the latest code at most every PUSH_EVERY ms.
  const latest = useRef({ code, language: lang, line });
  const sent = useRef("");
  useEffect(() => {
    latest.current = { code, language: lang, line };
  }, [code, lang, line]);
  useEffect(() => {
    if (!sharing) {
      sent.current = "";
      return;
    }
    let busy = false;
    const push = async () => {
      const now = JSON.stringify(latest.current);
      if (busy || now === sent.current) return;
      busy = true;
      try {
        await api(`/rooms/${room.id}/code`, { method: "PUT", body: latest.current });
        sent.current = now;
      } catch {
        /* the next tick retries; the room view shows if sharing was turned off */
      } finally {
        busy = false;
      }
    };
    void push();
    const t = setInterval(() => void push(), PUSH_EVERY);
    return () => clearInterval(t);
  }, [sharing, room.id]);

  // A chime when someone asks to see your code.
  const asked = room.requests.length;
  const settings = user?.settings;
  useEffect(() => {
    if (asked) ping(settings);
  }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps -- only when requests change

  async function run() {
    setRunning(true);
    try {
      setResult(await api<RunResult>("/code/run", { method: "POST", body: { language: lang, code, stdin, expected: null, problem_id: problemId } }));
    } catch (e) {
      fail(e);
    } finally {
      setRunning(false);
    }
  }

  const target = others.find((m) => m.user_id === watching);

  const mine = (
    <section className={cn("flex min-h-0 flex-col overflow-hidden rounded-2xl border bg-[#0b1020]", sharing ? "border-destructive/60" : "border-white/10")}>
      <header className="flex items-center gap-2 border-b border-white/10 px-3 py-1.5 text-xs text-[#e6e9f2]">
        <span className="mr-auto">Your code</span>
        {sharing && (
          <span className="flex items-center gap-1 rounded-full bg-destructive/20 px-2 py-0.5 font-mono text-[10px] text-[#ff8a8f]">
            <Radio className="size-3 animate-pulse" /> LIVE: the room can see this
          </span>
        )}
      </header>
      <div className="min-h-0 flex-1">
        <CodeEditor
          language={lang}
          value={code}
          onChange={setCode}
          fontSize={textSize}
          onMount={(ed) => {
            ed.onDidChangeCursorPosition((e) => setLine(e.position.lineNumber));
          }}
        />
      </div>
    </section>
  );

  const body = (
    <div className={cn("flex min-h-0 flex-col gap-3", full && "flex-1")}>
      {room.requests.map((r) => (
        <div key={r.user_id} role="alert" className="flex flex-wrap items-center gap-2 rounded-2xl border border-primary/50 bg-primary/15 px-4 py-2.5 text-sm">
          <Eye className="size-4 text-primary" />
          <span className="mr-auto">
            <b>{r.name}</b> is asking to see your code.
          </span>
          <Button size="sm" onClick={() => act("/share", "PUT", { on: true })}>
            Share live
          </Button>
          <Button size="sm" variant="ghost" onClick={() => act("/decline", "POST", { user_id: r.user_id })}>
            Not now
          </Button>
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={sharing ? "destructive" : "default"} onClick={() => act("/share", "PUT", { on: !sharing })} aria-pressed={sharing}>
          <MonitorUp /> {sharing ? "Stop sharing" : "Share my code"}
        </Button>
        <select value={lang} onChange={(e) => setLang(e.target.value as EditorLang)} aria-label="Language" className={select}>
          <option value="cpp">C++</option>
          <option value="java">Java</option>
          <option value="python">Python</option>
        </select>
        <TextSizeControl />
        <Button size="sm" variant="glass" onClick={run} loading={running}>
          {!running && <Play />} Run
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setFull((f) => !f)} aria-label={full ? "Exit full screen" : "Full screen"}>
          {full ? <Minimize2 /> : <Maximize2 />} <span className="hidden sm:inline">{full ? "Exit" : "Full screen"}</span>
        </Button>
        {problemId && !full && (
          <Button asChild size="sm" variant="ghost">
            <Link href={`/editor?problem=${problemId}`} target="_blank">
              <Code2 /> Main editor
            </Link>
          </Button>
        )}
      </div>

      {others.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] text-comment">{"// see a friend's code"}</span>
          {others.map((m) =>
            m.sharing ? (
              <Button key={m.user_id} size="sm" variant={watching === m.user_id ? "default" : "glass"} onClick={() => setWatching(watching === m.user_id ? null : m.user_id)}>
                <Eye /> Watch {m.name}
              </Button>
            ) : (
              <Button key={m.user_id} size="sm" variant="ghost" disabled={m.asked || m.away} onClick={() => act("/ask", "POST", { user_id: m.user_id })}>
                {m.asked ? `Waiting for ${m.name}...` : `Ask ${m.name} to share`}
              </Button>
            ),
          )}
        </div>
      )}

      <div className={cn("flex min-h-0 flex-col", full ? "flex-1" : target ? "h-[max(44rem,calc(100dvh-16rem))]" : "h-[max(24rem,calc(100dvh-24rem))]")}>
        {target && watching ? (
          full ? (
            <SplitPane storageKey="room" initial={50} left={mine} right={<Watching key={watching} roomId={room.id} memberId={watching} textSize={textSize} onClose={() => setWatching(null)} />} className="flex-1" />
          ) : (
            <div className="grid min-h-0 flex-1 grid-rows-2 gap-2 [&>*]:min-h-0">
              <Watching key={watching} roomId={room.id} memberId={watching} textSize={textSize} onClose={() => setWatching(null)} />
              {mine}
            </div>
          )
        ) : (
          <div className="flex min-h-0 flex-1 flex-col [&>*]:flex-1">{mine}</div>
        )}
      </div>

      <details className="rounded-2xl bg-foreground/[0.04] px-3 py-2 text-xs" open={!!result}>
        <summary className="cursor-pointer text-muted-foreground">Input and output</summary>
        <textarea value={stdin} onChange={(e) => setStdin(e.target.value)} rows={2} aria-label="Program input" placeholder="input (stdin)" className="mt-2 w-full rounded-xl border border-input bg-transparent px-3 py-2 font-mono outline-none" />
        {result && (
          <div className="mt-2 font-mono">
            <p className={result.accepted ? "text-string" : "text-destructive"}>{result.accepted ? "✓ ran" : `✗ ${result.status}`}</p>
            <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap rounded-xl bg-foreground/[0.05] p-2">{result.stdout || result.compile_output || result.stderr || " "}</pre>
          </div>
        )}
      </details>
    </div>
  );

  // Full screen is portalled: a glass card's blur would trap a fixed overlay inside it.
  if (full)
    return (
      <>
        <GlassCard className="p-5 text-center text-sm text-muted-foreground">The workspace is open in full screen.</GlassCard>
        {createPortal(
          <div className="fixed inset-0 z-50 flex flex-col gap-3 overflow-y-auto bg-background p-3 sm:p-5">
            <p className="font-mono text-sm">
              <span className="text-function">&gt;</span> {room.name}
              {room.problem ? ` · ${room.problem.title}` : ""}
            </p>
            {body}
          </div>,
          document.body,
        )}
      </>
    );

  return (
    <GlassCard className="min-w-0 p-4">
      <h2 className="mb-3 font-semibold tracking-tight">Code together</h2>
      {body}
    </GlassCard>
  );
}
