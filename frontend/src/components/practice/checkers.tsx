"use client";

/** Explain-it checker and TLE predictor. */
import { Gauge, MessageSquareQuote, Mic, MicOff } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { toast } from "sonner";
import { EngineBadge } from "@/components/notes/notes";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { InlineLoader } from "@/components/ui/loaders";
import { api, ApiError } from "@/lib/api";
import type { Explain, Tle } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useSpeechRecognition } from "@/lib/voice";
import { type Code, CodeBox, fieldClass, type Picked, ProblemPicker, ToolHeader } from "./shared";

function useAsk<T>() {
  const [result, setResult] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  async function ask(path: string, body: unknown) {
    setBusy(true);
    setResult(null);
    try {
      setResult(await api<T>(path, { method: "POST", body }));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't check");
    } finally {
      setBusy(false);
    }
  }
  return { result, busy, ask };
}

const VERDICT: Record<Explain["verdict"], { label: string; className: string }> = {
  correct: { label: "Right direction ✓", className: "border-string/40 bg-string/[0.08] text-string" },
  partly: { label: "Partly right", className: "border-number/40 bg-number/[0.08] text-number" },
  wrong: { label: "This won't work ✗", className: "border-destructive/40 bg-destructive/[0.08] text-destructive" },
  unsure: { label: "Can't judge", className: "border-[var(--glass-border)] bg-foreground/[0.04] text-muted-foreground" },
};

export function ExplainTool({ initial }: { initial: Picked }) {
  const [problem, setProblem] = useState<Picked>(initial);
  const [approach, setApproach] = useState("");
  const { result, busy, ask } = useAsk<Explain>();
  const speech = useSpeechRecognition({ lang: "en-IN", onFinal: (t) => setApproach((p) => (p ? `${p.trimEnd()} ${t}` : t)) });
  // The picked problem arrives after the first render when opened from a link.
  const [seen, setSeen] = useState(initial?.id);
  if (initial?.id !== seen) {
    setSeen(initial?.id);
    setProblem(initial);
  }

  return (
    <div className="space-y-5 pt-2">
      <ToolHeader title="explain it" />
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
      <GlassCard className="relative z-10 space-y-4 p-6 sm:p-8">
        <p className="text-sm text-muted-foreground">Describe your approach before coding. You&apos;ll learn whether it works, without being given code.</p>
        <ProblemPicker value={problem} onChange={setProblem} />
        <textarea value={approach + (speech.interim ? ` ${speech.interim}` : "")} onChange={(e) => setApproach(e.target.value)} rows={12} maxLength={4000} aria-label="Your approach" placeholder="First I sort, then use two pointers... O(n log n)" className={fieldClass} />
        <div className="flex flex-wrap items-center gap-2">
          {speech.supported && (
            <Button type="button" size="sm" variant={speech.listening ? "destructive" : "glass"} onClick={() => (speech.listening ? speech.stop() : speech.start())}>
              {speech.listening ? <MicOff /> : <Mic />} {speech.listening ? "Stop" : "Speak"}
            </Button>
          )}
          <Button className="ml-auto" loading={busy} disabled={!problem || approach.trim().length < 10} onClick={() => ask("/practice/explain", { problem_id: problem!.id, approach })}>
            {!busy && <MessageSquareQuote />} Check my approach
          </Button>
        </div>
      </GlassCard>
      <GlassCard className="min-h-64 p-6 sm:p-8">
        {busy && <InlineLoader label="reading your approach" />}
        {!busy && !result && <p className="py-16 text-center font-mono text-sm text-muted-foreground">{"> the verdict shows up here."}</p>}
        {result && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={cn("space-y-2 rounded-2xl border p-4", VERDICT[result.verdict].className)} role="status">
            <p className="flex items-center gap-2 font-semibold">
              {VERDICT[result.verdict].label} <EngineBadge engine={result.engine} />
            </p>
            <p className="text-sm text-foreground">{result.feedback}</p>
            {result.missing.length > 0 && (
              <ul className="space-y-1 text-sm text-foreground">
                {result.missing.map((m) => (
                  <li key={m}>→ {m}</li>
                ))}
              </ul>
            )}
            {result.complexity && <p className="font-mono text-xs text-muted-foreground">complexity: {result.complexity}</p>}
          </motion.div>
        )}
      </GlassCard>
      </div>
    </div>
  );
}

export function TleTool() {
  const [constraints, setConstraints] = useState("");
  const [code, setCode] = useState<Code>({ language: "cpp", code: "" });
  const { result, busy, ask } = useAsk<Tle>();

  return (
    <div className="space-y-5 pt-2">
      <ToolHeader title="tle predictor" />
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
      <GlassCard className="space-y-4 p-6 sm:p-8">
        <label className="block">
          <span className="mb-1.5 block font-mono text-[11px] text-comment">{"// constraints"}</span>
          <textarea value={constraints} onChange={(e) => setConstraints(e.target.value)} rows={3} maxLength={2000} placeholder={"1 <= n <= 2*10^5\n1 <= a_i <= 10^9"} className={`${fieldClass} font-mono`} />
        </label>
        <CodeBox label="your code (optional)" value={code} onChange={setCode} />
        <Button
          loading={busy}
          disabled={constraints.trim().length < 2}
          onClick={() => ask("/practice/tle", { constraints, code: code.code.trim() ? code.code : null, language: code.language })}
        >
          {!busy && <Gauge />} Predict
        </Button>
      </GlassCard>
      <GlassCard className="min-h-64 p-6 sm:p-8">
        {busy && <InlineLoader label="estimating" />}
        {!busy && !result && <p className="py-16 text-center font-mono text-sm text-muted-foreground">{"> the prediction shows up here."}</p>}
        {result && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-3" role="status">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-foreground/[0.04] p-4">
                <p className="text-[11px] text-muted-foreground">Target</p>
                <p className="font-mono text-xl font-semibold text-function">{result.target_complexity || "—"}</p>
              </div>
              <div className={cn("rounded-2xl p-4", result.will_tle ? "animate-shake bg-destructive/10" : result.will_tle === false ? "bg-string/10" : "bg-foreground/[0.04]")}>
                <p className="text-[11px] text-muted-foreground">Your code</p>
                <p className="font-mono text-xl font-semibold">{result.code_complexity || "—"}</p>
                {result.will_tle !== null && <p className={cn("text-xs font-medium", result.will_tle ? "text-destructive" : "text-string")}>{result.will_tle ? "Likely TLE" : "Should pass"}</p>}
              </div>
            </div>
            <p className="text-sm">{result.reason}</p>
            {result.advice && <p className="text-sm text-muted-foreground">{result.advice}</p>}
            <EngineBadge engine={result.engine} />
          </motion.div>
        )}
      </GlassCard>
      </div>
    </div>
  );
}
