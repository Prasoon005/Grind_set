"use client";

/** AI interviewer: approach first, follow-ups, voice in and out, scorecard at the end. */
import { Flag, Maximize2, Mic, MicOff, Minimize2, Play, Send, Settings2, Volume2, VolumeX } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CodeEditor } from "@/components/editor/code-editor";
import { EngineBadge } from "@/components/notes/notes";
import { DifficultyBadge, PlatformLink } from "@/components/problems/badges";
import { ProgressBar } from "@/components/problems/progress-ring";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { InlineLoader, Skeleton } from "@/components/ui/loaders";
import { SplitPane, TextSizeControl, useTextSize } from "@/components/ui/split-pane";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { EditorLang } from "@/lib/editor/snippets";
import { useStoredNumber } from "@/lib/hooks";
import type { Interview, InterviewSummary } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";
import { speak, useEnglishVoices, useSpeechRecognition } from "@/lib/voice";
import { type Picked, ProblemPicker, ToolHeader } from "./shared";

const VOICE_KEY = "grindset:interview-voice";
const VERDICTS: Record<string, { label: string; className: string }> = {
  strong_hire: { label: "Strong hire", className: "text-string" },
  hire: { label: "Hire", className: "text-string" },
  lean_hire: { label: "Lean hire", className: "text-number" },
  no_hire: { label: "Not yet", className: "text-destructive" },
};
const SCORES = [
  ["problem_solving", "Problem solving"],
  ["communication", "Communication"],
  ["code_quality", "Code quality"],
  ["complexity_analysis", "Complexity analysis"],
] as const;
const selectClass = "h-8 rounded-full border border-input bg-[var(--background)] px-3 text-xs";

function Lobby({ initial }: { initial: Picked }) {
  const router = useRouter();
  const [problem, setProblem] = useState<Picked>(initial);
  const [language, setLanguage] = useState<Interview["language"]>("english");
  const [busy, setBusy] = useState(false);
  const { data: history } = useApi<InterviewSummary[]>("/practice/interviews", { revalidateOnMount: true });

  async function start() {
    setBusy(true);
    try {
      const s = await api<Interview>("/practice/interviews", { method: "POST", body: { problem_id: problem?.id ?? null, language } });
      router.replace(`/practice?tool=interview&id=${s.id}`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't start");
      setBusy(false);
    }
  }

  return (
    <>
      <GlassCard className="mx-auto max-w-3xl space-y-4 p-6 sm:p-8">
        <h2 className="text-2xl font-semibold tracking-tight">AI interviewer</h2>
        <p className="text-sm text-muted-foreground">Asks for your approach before code, pushes with follow-ups, and gives a scorecard. Type or speak.</p>
        <ProblemPicker value={problem} onChange={setProblem} placeholder="Pick a problem, or leave empty for a random one" />
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            Language
            <select value={language} onChange={(e) => setLanguage(e.target.value as Interview["language"])} className={selectClass}>
              <option value="english">English</option>
              <option value="hinglish">Hinglish</option>
            </select>
          </label>
          <Button size="lg" className="ml-auto" onClick={start} loading={busy}>
            {!busy && <Play />} {problem ? "Start interview" : "Surprise me"}
          </Button>
        </div>
      </GlassCard>
      {history && history.length > 0 && (
        <GlassCard className="mx-auto max-w-3xl p-5">
          <p className="mb-2 text-sm text-muted-foreground">Past interviews</p>
          <ul>
            {history.map((h) => (
              <li key={h.id}>
                <Link href={`/practice?tool=interview&id=${h.id}`} className="flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm hover:bg-foreground/[0.05]">
                  <span className="truncate">{h.title}</span>
                  <span className={cn("shrink-0 font-mono text-xs", h.verdict ? VERDICTS[h.verdict]?.className : "text-muted-foreground")}>
                    {h.verdict ? VERDICTS[h.verdict]?.label : "in progress"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </GlassCard>
      )}
    </>
  );
}

function Scorecard({ session }: { session: Interview }) {
  const card = session.scorecard;
  if (!card) return <p className="text-center font-mono text-sm text-muted-foreground">{"> interview ended without answers."}</p>;
  const v = VERDICTS[card.verdict];
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className={cn("text-2xl font-semibold tracking-tight", v?.className)}>{v?.label}</h3>
        <EngineBadge engine={card.engine} />
      </div>
      <p className="text-sm">{card.summary}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {SCORES.map(([key, label]) => (
          <div key={key}>
            <div className="mb-1 flex justify-between font-mono text-xs">
              <span>{label}</span>
              <span className="text-muted-foreground">{card[key]}/5</span>
            </div>
            <ProgressBar value={card[key]} total={5} />
          </div>
        ))}
      </div>
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        {(
          [
            ["Strengths", card.strengths, "text-string", "✓"],
            ["Improve", card.improvements, "text-number", "→"],
          ] as const
        ).map(([title, items, color, mark]) => (
          <div key={title}>
            <p className={cn("mb-1 text-xs font-semibold", color)}>{title}</p>
            <ul className="space-y-1">
              {items.map((s) => (
                <li key={s} className="flex gap-2">
                  <span className={color}>{mark}</span>
                  {s}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </motion.div>
  );
}

function Bubbles({ session, textSize }: { session: Interview; textSize?: number }) {
  return session.transcript.map((t, i) => (
    <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={cn("max-w-[92%] rounded-2xl px-4 py-2.5", t.role === "candidate" ? "ml-auto bg-primary/15" : "bg-foreground/[0.06]")}>
      <p className="mb-0.5 font-mono text-[10px] text-muted-foreground">{t.role === "candidate" ? "you" : "interviewer"}</p>
      <p className="whitespace-pre-wrap leading-relaxed" style={{ fontSize: textSize }}>
        {t.text}
      </p>
      {t.code && <pre className="mt-2 max-h-48 overflow-auto rounded-xl bg-[#0b1020] p-3 font-mono text-[11px] text-[#e6e9f2]">{t.code}</pre>}
    </motion.div>
  ));
}

function ProblemTitle({ session }: { session: Interview }) {
  if (!session.problem) return null;
  return (
    <>
      <h2 className="truncate text-lg font-semibold tracking-tight">{session.problem.title}</h2>
      <DifficultyBadge difficulty={session.problem.difficulty} />
      {session.problem.links.map((l) => (
        <PlatformLink key={l.url} platform={l.platform} url={l.url} />
      ))}
    </>
  );
}

/** The live interview: a full-screen workspace with conversation and code side by side, both resizable. */
function Live({ session, onChange }: { session: Interview; onChange: (s: Interview) => Promise<unknown> }) {
  const { user } = useAuth();
  const [textSize] = useTextSize();
  const codeKey = `grindset:interview-code:${session.id}`;
  const [lang, setLang] = useState<EditorLang>(() => (localStorage.getItem("grindset:editor-lang") as EditorLang) || "cpp");
  const [code, setCode] = useState(() => localStorage.getItem(codeKey) ?? "");
  const [text, setText] = useState("");
  const [full, setFull] = useState(true);
  const [voiceOn, setVoiceOn] = useState(() => user?.settings.sound !== false);
  const [showVoice, setShowVoice] = useState(false);
  const voices = useEnglishVoices();
  const [voiceName, setVoiceName] = useState(() => localStorage.getItem(VOICE_KEY) ?? "");
  const [rate, setRate] = useStoredNumber("grindset:speech-rate", 0.95);
  const [busy, setBusy] = useState<"reply" | "card" | null>(null);
  const speech = useSpeechRecognition({ lang: "en-IN", onFinal: (t) => setText((p) => (p ? `${p.trimEnd()} ${t}` : t)) });
  const bottom = useRef<HTMLDivElement>(null);
  const spoken = useRef(0);
  const [sentCode, setSentCode] = useState(() => [...session.transcript].reverse().find((t) => t.code)?.code ?? "");

  useEffect(() => {
    localStorage.setItem(codeKey, code);
  }, [code, codeKey]);

  const turns = session.transcript;
  const volume = user?.settings.volume;
  const say = (line: string, overrides: { voiceName?: string; rate?: number } = {}) => speak(line, { volume, rate, voiceName, ...overrides });
  useEffect(() => {
    if (turns.length <= spoken.current) return;
    const last = turns[turns.length - 1];
    const opening = turns.length === 1;
    // Speak new questions (and the opening one), not old history on reload.
    if (voiceOn && last.role === "interviewer" && (opening || spoken.current > 0)) speak(last.text, { volume, rate, voiceName });
    spoken.current = turns.length;
    bottom.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [turns, voiceOn, volume, rate, voiceName]);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  const lastQuestion = [...turns].reverse().find((t) => t.role === "interviewer")?.text ?? "";
  const newCode = code.trim() !== "" && code !== sentCode;

  async function send() {
    if ((!text.trim() && !newCode) || busy) return;
    if (speech.listening) speech.stop();
    setBusy("reply");
    try {
      const body = { text: text.trim() || "Here is my code.", code: newCode ? code : null };
      const s = await api<Interview>(`/practice/interviews/${session.id}/message`, { method: "POST", body });
      if (newCode) setSentCode(code);
      setText("");
      await onChange(s);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't send");
    } finally {
      setBusy(null);
    }
  }

  async function finish() {
    setBusy("card");
    window.speechSynthesis?.cancel();
    try {
      await onChange(await api<Interview>(`/practice/interviews/${session.id}/finish`, { method: "POST" }));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't score the interview");
      setBusy(null);
    }
  }

  const sendKey = useRef(send);
  useEffect(() => {
    sendKey.current = send;
  });

  const icon = "rounded-full p-2 text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground";

  const conversation = (
    <section className="glass flex min-h-0 flex-col overflow-hidden rounded-3xl">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        <Bubbles session={session} textSize={textSize} />
        {busy === "reply" && <InlineLoader label="interviewer is thinking" />}
        <div ref={bottom} />
      </div>
      <div className="space-y-2 border-t p-3">
        <textarea
          value={text + (speech.interim ? (text ? " " : "") + speech.interim : "")}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void send();
          }}
          rows={4}
          maxLength={4000}
          aria-label="Your answer"
          placeholder="Explain your approach... (Ctrl+Enter to send)"
          style={{ fontSize: textSize }}
          className={cn("w-full resize-y rounded-2xl border border-input bg-[var(--glass-fill)] px-4 py-3 outline-none placeholder:text-muted-foreground/55 focus-visible:border-primary/60", speech.listening && "border-destructive/50")}
        />
        {speech.error && <p className="text-xs text-destructive">{speech.error}</p>}
        <div className="flex flex-wrap items-center gap-2">
          {speech.supported && (
            <Button
              type="button"
              size="sm"
              variant={speech.listening ? "destructive" : "glass"}
              onClick={() => {
                if (speech.listening) speech.stop();
                else {
                  window.speechSynthesis?.cancel(); // don't let the mic hear the interviewer
                  speech.start();
                }
              }}
            >
              {speech.listening ? <MicOff /> : <Mic />} {speech.listening ? "Stop" : "Speak"}
            </Button>
          )}
          {newCode && <span className="font-mono text-[11px] text-comment">{"// code goes with your next message"}</span>}
          <Button type="button" size="sm" className="ml-auto" onClick={send} loading={busy === "reply"} disabled={(!text.trim() && !newCode) || busy !== null}>
            <Send /> Send
          </Button>
        </div>
      </div>
    </section>
  );

  const editor = (
    <section className="glass flex min-h-0 flex-col overflow-hidden rounded-3xl">
      <div className="flex items-center gap-2 border-b px-4 py-2">
        <span className="font-mono text-[11px] text-comment">{"// your code"}</span>
        <select value={lang} onChange={(e) => setLang(e.target.value as EditorLang)} className={cn(selectClass, "ml-auto")} aria-label="Code language">
          <option value="cpp">C++</option>
          <option value="java">Java</option>
          <option value="python">Python</option>
        </select>
      </div>
      <div className="min-h-0 flex-1">
        <CodeEditor
          language={lang}
          value={code}
          onChange={setCode}
          fontSize={textSize}
          onMount={(ed, monaco) => {
            ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => void sendKey.current());
          }}
        />
      </div>
    </section>
  );

  return (
    <div className={full ? "fixed inset-0 z-40 flex flex-col gap-3 bg-background/95 p-3 backdrop-blur-xl sm:p-4" : "flex h-[calc(100dvh-10rem)] min-h-[36rem] flex-col gap-3"}>
      <header className="relative z-10 flex flex-wrap items-center gap-2">
        <div className="mr-auto flex min-w-0 flex-wrap items-center gap-2">
          <ProblemTitle session={session} />
        </div>
        <TextSizeControl />
        <button
          onClick={() => {
            window.speechSynthesis?.cancel();
            setVoiceOn((v) => !v);
          }}
          className={icon}
          aria-label={voiceOn ? "Mute interviewer" : "Let the interviewer speak"}
          title={voiceOn ? "Mute interviewer" : "Let the interviewer speak"}
        >
          {voiceOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
        </button>
        <button onClick={() => setShowVoice((v) => !v)} className={icon} aria-label="Voice settings" aria-expanded={showVoice} title="Voice settings">
          <Settings2 className="size-4" />
        </button>
        <button onClick={() => setFull((f) => !f)} className={icon} aria-label={full ? "Exit full screen" : "Full screen"} title={full ? "Exit full screen" : "Full screen"}>
          {full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
        </button>
        <Button size="sm" variant="glass" onClick={finish} loading={busy === "card"} disabled={busy !== null}>
          <Flag /> End interview
        </Button>
        {showVoice && (
          <div className="glass-strong absolute right-0 top-12 w-80 max-w-full space-y-3 rounded-2xl p-4 text-sm">
            <label className="block">
              <span className="mb-1 block text-xs text-muted-foreground">Voice</span>
              <select
                value={voiceName}
                onChange={(e) => {
                  setVoiceName(e.target.value);
                  localStorage.setItem(VOICE_KEY, e.target.value);
                  say(lastQuestion, { voiceName: e.target.value });
                }}
                className={cn(selectClass, "w-full")}
              >
                <option value="">Clearest available</option>
                {voices.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name.replace(/^(Microsoft|Google) /, "")} ({v.lang})
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 flex justify-between text-xs text-muted-foreground">
                Speed <span className="font-mono">{rate.toFixed(2)}×</span>
              </span>
              <input type="range" min={0.7} max={1.3} step={0.05} value={rate} onChange={(e) => setRate(Number(e.target.value))} className="w-full accent-[var(--primary)]" />
            </label>
            <Button size="sm" variant="glass" onClick={() => say(lastQuestion)}>
              <Volume2 /> Repeat the question
            </Button>
            <p className="text-[11px] text-muted-foreground">Voices come from your browser. Microsoft Edge has the clearest ones (named &quot;Natural&quot;).</p>
          </div>
        )}
      </header>
      <SplitPane storageKey="interview" initial={42} left={conversation} right={editor} className="flex-1" />
    </div>
  );
}

function Room({ id }: { id: string }) {
  const { data: session, error, mutate } = useApi<Interview>(`/practice/interviews/${id}`, { revalidateOnMount: true, keepPreviousData: false });
  if (error) return <GlassCard className="mx-auto max-w-3xl p-8 text-center font-mono text-sm">{"> interview not found."}</GlassCard>;
  if (!session) return <Skeleton className="mx-auto h-96 max-w-3xl rounded-3xl" />;
  if (session.status === "active") return <Live session={session} onChange={(s) => mutate(s, { revalidate: false })} />;
  return (
    <GlassCard className="mx-auto max-w-3xl space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <ProblemTitle session={session} />
      </div>
      <Scorecard session={session} />
      <details>
        <summary className="cursor-pointer text-sm text-muted-foreground">Conversation</summary>
        <div className="mt-3 space-y-3 text-sm">
          <Bubbles session={session} />
        </div>
      </details>
      <Button asChild>
        <Link href="/practice?tool=interview">New interview</Link>
      </Button>
    </GlassCard>
  );
}

export function InterviewTool({ id, initial }: { id: string | null; initial: Picked }) {
  return (
    <div className="space-y-5 pt-2">
      <ToolHeader title="interview" />
      {id ? <Room key={id} id={id} /> : <Lobby initial={initial} />}
    </div>
  );
}
