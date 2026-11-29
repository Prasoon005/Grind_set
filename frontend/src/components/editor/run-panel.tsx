"use client";

import { Cpu, MemoryStick, Play, TriangleAlert } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Button } from "@/components/ui/button";
import type { Example, RunResult } from "@/lib/types";
import { cn } from "@/lib/utils";

const MISTAKE_LABEL: Record<string, string> = {
  off_by_one: "off-by-one",
  overflow: "overflow",
  wrong_pattern: "wrong pattern",
  edge_case: "edge case",
  tle: "TLE",
  other: "other",
};

function Area({ label, value, onChange, placeholder, rows = 4 }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
  return (
    <label className="block">
      <span className="mb-1 block font-mono text-[11px] text-comment">{`// ${label}`}</span>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        spellCheck={false}
        placeholder={placeholder}
        className="w-full resize-y rounded-xl border border-input bg-[var(--glass-fill)] px-3 py-2 font-mono text-xs outline-none placeholder:text-muted-foreground/50 focus-visible:border-primary/60 focus-visible:ring-4 focus-visible:ring-primary/15"
      />
    </label>
  );
}

/** "compiling..." line with a blinking cursor (spec §6 code compile loader). */
function Compiling() {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="rounded-2xl bg-foreground/[0.04] p-4 font-mono text-xs">
      <p>
        <span className="text-function">&gt;</span> compiling... <span className="inline-block h-3 w-1.5 translate-y-0.5 animate-blink bg-foreground/70" />
      </p>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-foreground/[0.06]">
        <motion.div className="h-full w-1/3 rounded-full bg-primary" animate={{ x: ["-100%", "300%"] }} transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }} />
      </div>
    </motion.div>
  );
}

export function Verdict({ result }: { result: RunResult }) {
  const ok = result.accepted;
  const out = result.compile_output || result.stderr;
  return (
    <motion.div
      key={result.submission_id}
      initial={{ rotateX: 80, opacity: 0, y: -6 }}
      animate={{ rotateX: 0, opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 22 }}
      style={{ transformPerspective: 800 }}
      className={cn(
        "rounded-2xl border p-4",
        ok ? "border-string/40 bg-string/[0.07] shadow-[0_0_30px_-8px_var(--syntax-string)]" : "animate-shake border-destructive/40 bg-destructive/[0.07]",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className={cn("font-mono text-sm font-semibold", ok ? "text-string" : "text-destructive")}>{ok ? (result.matched_expected ? "✓ Accepted · output matches" : "✓ Ran successfully") : `✗ ${result.status}`}</p>
        <span className="flex items-center gap-3 font-mono text-[11px] text-muted-foreground">
          {result.time_ms != null && (
            <span className="flex items-center gap-1">
              <Cpu className="size-3" /> {result.time_ms} ms
            </span>
          )}
          {result.memory_kb != null && (
            <span className="flex items-center gap-1">
              <MemoryStick className="size-3" /> {(result.memory_kb / 1024).toFixed(1)} MB
            </span>
          )}
        </span>
      </div>
      {result.stdout != null && (
        <>
          <p className="mb-1 mt-3 font-mono text-[11px] text-comment">{"// stdout"}</p>
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-xl bg-foreground/[0.05] p-3 font-mono text-xs">{result.stdout || " "}</pre>
        </>
      )}
      {out && (
        <>
          <p className="mb-1 mt-3 font-mono text-[11px] text-comment">{result.compile_output ? "// compiler" : "// stderr"}</p>
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-xl bg-destructive/[0.06] p-3 font-mono text-xs text-destructive">{out}</pre>
        </>
      )}
      {result.mistake && (
        <div className="mt-3 flex gap-2 rounded-xl bg-number/10 p-3 text-xs">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-number" />
          <p>
            <span className="font-mono text-number">mistake journal · {MISTAKE_LABEL[result.mistake.category]}</span>
            <br />
            {result.mistake.description}
          </p>
        </div>
      )}
      <p className="mt-2 font-mono text-[10px] text-muted-foreground">{result.language_name}</p>
    </motion.div>
  );
}

export type TestRun = { index: number; total: number; results: RunResult[] };

/** One row per sample test; failures open to show expected vs got. */
export function TestResults({ run, examples, running }: { run: TestRun; examples: Example[]; running: boolean }) {
  const passed = run.results.filter((r) => r.accepted).length;
  const mistake = run.results.find((r) => r.mistake)?.mistake;
  return (
    <div className="space-y-2" role="status">
      <p className="font-mono text-xs">
        {running ? `running test ${run.index + 1} / ${run.total}...` : `${passed} / ${run.total} sample tests passed`}
      </p>
      {run.results.map((r, i) => (
        <details key={r.submission_id} open={!r.accepted} className={cn("rounded-xl border px-3 py-2", r.accepted ? "border-string/40 bg-string/[0.07]" : "border-destructive/40 bg-destructive/[0.07]")}>
          <summary className={cn("cursor-pointer font-mono text-xs font-semibold", r.accepted ? "text-string" : "text-destructive")}>
            {r.accepted ? "✓" : "✗"} test {i + 1} · {r.status}
            {r.time_ms != null && <span className="ml-2 font-normal text-muted-foreground">{r.time_ms} ms</span>}
          </summary>
          {(
            [
              ["input", examples[i]?.input],
              ["expected", examples[i]?.output],
              ["got", r.stdout],
              ["error", r.compile_output || r.stderr],
            ] as const
          ).map(([label, text]) =>
            text ? (
              <div key={label}>
                <p className="mb-1 mt-2 font-mono text-[11px] text-comment">{`// ${label}`}</p>
                <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded-lg bg-foreground/[0.05] p-2 font-mono text-xs">{text}</pre>
              </div>
            ) : null,
          )}
        </details>
      ))}
      {mistake && (
        <p className="rounded-xl bg-number/10 p-3 text-xs">
          <span className="font-mono text-number">mistake journal · {MISTAKE_LABEL[mistake.category]}</span>
          <br />
          {mistake.description}
        </p>
      )}
      {!running && passed < run.total && <p className="text-[11px] text-muted-foreground">If the question allows any valid answer, a different output can still be correct.</p>}
    </div>
  );
}

export function RunPanel({
  stdin,
  setStdin,
  expected,
  setExpected,
  running,
  result,
  onRun,
}: {
  stdin: string;
  setStdin: (v: string) => void;
  expected: string;
  setExpected: (v: string) => void;
  running: boolean;
  result: RunResult | null;
  onRun: () => void;
}) {
  return (
    <div className="space-y-3">
      <Area label="custom input (stdin)" value={stdin} onChange={setStdin} placeholder="5&#10;1 2 3 4 5" />
      <Area label="expected output (optional: compares)" value={expected} onChange={setExpected} rows={2} placeholder="15" />
      <Button onClick={onRun} loading={running} className="w-full">
        {!running && <Play />} Run <kbd className="ml-1 rounded border border-white/30 px-1 font-mono text-[10px] opacity-80">Ctrl ↵</kbd>
      </Button>
      <AnimatePresence mode="wait">{running ? <Compiling key="c" /> : result ? <Verdict key={result.submission_id} result={result} /> : null}</AnimatePresence>
    </div>
  );
}
