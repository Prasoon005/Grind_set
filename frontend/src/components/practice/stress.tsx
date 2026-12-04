"use client";

/** Edge-case generator + stress tester: brute vs your solution, stop at the first mismatch. */
import { FlaskConical, Sparkles, Square } from "lucide-react";
import { motion } from "motion/react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { EngineBadge } from "@/components/notes/notes";
import { ProgressBar } from "@/components/problems/progress-ring";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { api, ApiError } from "@/lib/api";
import type { EdgeCases, StressCase } from "@/lib/types";
import { cn } from "@/lib/utils";
import { type Code, CodeBox, fieldClass, type Picked, ProblemPicker, ToolHeader } from "./shared";

const STARTER_GENERATOR = `# Reads a seed, prints ONE small random input.
import random

random.seed(int(input()))
n = random.randint(1, 8)
print(n)
print(*[random.randint(-10, 10) for _ in range(n)])
`;
const TESTS = 20;

function Output({ label, text, bad }: { label: string; text: string; bad?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-xs font-medium text-muted-foreground first-letter:uppercase">{label}</p>
      <pre className={cn("max-h-40 overflow-auto whitespace-pre-wrap rounded-xl p-3 font-mono text-xs", bad ? "bg-destructive/10" : "bg-foreground/[0.05]")}>{text || " "}</pre>
    </div>
  );
}

function CaseResult({ r, title }: { r: StressCase; title: string }) {
  const bad = r.match === false || !!r.failed;
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={cn("space-y-2 rounded-2xl border p-4", bad ? "border-destructive/40" : "border-string/40")} role="status">
      <p className={cn("figures text-sm font-semibold", bad ? "text-destructive" : "text-string")}>{title}</p>
      <Output label="input" text={r.input} />
      {r.failed ? (
        <Output label={`${r.failed.program}: ${r.failed.verdict}`} text={r.failed.detail} bad />
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {r.brute_output !== null && <Output label="brute (expected)" text={r.brute_output} />}
          <Output label="your solution" text={r.solution_output ?? ""} bad={r.match === false} />
        </div>
      )}
    </motion.div>
  );
}

export function StressTool() {
  const [problem, setProblem] = useState<Picked>(null);
  const [notes, setNotes] = useState("");
  const [solution, setSolution] = useState<Code>({ language: "cpp", code: "" });
  const [brute, setBrute] = useState<Code>({ language: "cpp", code: "" });
  const [generator, setGenerator] = useState(STARTER_GENERATOR);
  const [edges, setEdges] = useState<EdgeCases | null>(null);
  const [busy, setBusy] = useState<"edges" | "stress" | number | null>(null);
  const [progress, setProgress] = useState(0);
  const [found, setFound] = useState<{ result: StressCase; title: string } | null>(null);
  const stop = useRef(false);

  const program = (c: Code) => (c.code.trim() ? { language: c.language, code: c.code } : null);
  const fail = (e: unknown) => toast.error(e instanceof ApiError ? e.detail : "Couldn't run");

  async function suggest() {
    setBusy("edges");
    try {
      const res = await api<EdgeCases>("/practice/edge-cases", { method: "POST", body: { problem_id: problem?.id ?? null, notes } });
      setEdges(res);
      setGenerator(res.generator);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  async function runEdge(index: number, input: string) {
    setBusy(index);
    setFound(null);
    try {
      const result = await api<StressCase>("/practice/stress", { method: "POST", body: { solution: program(solution), brute: program(brute), stdin: input } });
      const title = result.failed ? `Case ${index + 1}: ${result.failed.verdict}` : result.match === false ? `Case ${index + 1}: mismatch` : result.match ? `Case ${index + 1}: same output ✓` : `Case ${index + 1}: output`;
      setFound({ result, title });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  async function stress() {
    setBusy("stress");
    setFound(null);
    setProgress(0);
    stop.current = false;
    const base = Math.floor(Math.random() * 100_000);
    let last: StressCase | null = null;
    try {
      for (let i = 0; i < TESTS && !stop.current; i++) {
        last = await api<StressCase>("/practice/stress", { method: "POST", body: { solution: program(solution), brute: program(brute), generator, seed: base + i } });
        if (last.failed || last.match === false) {
          setFound({ result: last, title: last.failed ? `Test ${i + 1}: ${last.failed.program} crashed` : `First mismatch on test ${i + 1}` });
          return;
        }
        setProgress(i + 1);
      }
      if (last) setFound({ result: last, title: `${stop.current ? "Stopped. " : ""}No mismatch. Last test shown ✓` });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  const running = busy !== null;

  return (
    <div className="space-y-5 pt-2">
      <ToolHeader title="stress tester" />
      <GlassCard className="p-5 sm:p-6">
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        <div className="min-w-0 space-y-4">
        <p className="text-sm text-muted-foreground">Random small inputs on your solution and a brute force. The first disagreement is your bug. Both programs read stdin and print the answer.</p>
        <CodeBox label="your solution" value={solution} onChange={setSolution} problemId={problem?.id} />
        <CodeBox label="brute force (simple but surely correct)" value={brute} onChange={setBrute} problemId={problem?.id} rows={7} />

        </div>
        <div className="min-w-0 space-y-4">
        <div className="space-y-2 rounded-2xl bg-foreground/[0.04] p-4">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <Sparkles className="size-4 text-keyword" /> Edge cases and generator
          </p>
          <ProblemPicker value={problem} onChange={setProblem} placeholder="Problem (optional)" />
          <input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} aria-label="Input format" placeholder="Input format: first line n, second line n integers" className={fieldClass} />
          <Button size="sm" variant="glass" onClick={suggest} loading={busy === "edges"} disabled={running}>
            Suggest tricky inputs
          </Button>
          {edges && (
            <>
              <EngineBadge engine={edges.engine} />
              {edges.engine === "local" && <p className="text-xs text-muted-foreground">Offline: these assume an array input. Edit the generator to match yours.</p>}
              <ul className="space-y-1.5">
                {edges.cases.map((c, i) => (
                  <li key={i} className="flex items-start gap-2 rounded-xl bg-foreground/[0.04] p-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs">{c.why}</p>
                      <pre className="mt-1 max-h-20 overflow-auto text-xs font-medium text-muted-foreground">{c.input}</pre>
                    </div>
                    <Button size="sm" variant="ghost" loading={busy === i} disabled={running || !solution.code.trim()} onClick={() => runEdge(i, c.input)}>
                      Run
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">{"Generator (Python): reads a seed, prints one input"}</span>
            <textarea value={generator} onChange={(e) => setGenerator(e.target.value)} rows={7} spellCheck={false} className={`${fieldClass} font-mono !text-xs`} />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button loading={busy === "stress"} disabled={running || !solution.code.trim() || !brute.code.trim() || !generator.trim()} onClick={stress}>
            {busy !== "stress" && <FlaskConical />} Run {TESTS} random tests
          </Button>
          {busy === "stress" && (
            <Button variant="glass" onClick={() => (stop.current = true)}>
              <Square /> Stop
            </Button>
          )}
        </div>
        {busy === "stress" && (
          <div role="status">
            <p className="mb-1 figures text-xs text-muted-foreground">
              passed {progress} / {TESTS}
            </p>
            <ProgressBar value={progress} total={TESTS} />
          </div>
        )}
        {found && <CaseResult r={found.result} title={found.title} />}
        </div>
        </div>
      </GlassCard>
    </div>
  );
}
