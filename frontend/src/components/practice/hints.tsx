"use client";

/** Hint ladder: nudge -> pattern -> approach. Each one makes the problem come back sooner in revision. */
import { Lightbulb, Lock, MessageSquareQuote } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { InlineLoader } from "@/components/ui/loaders";
import { api, ApiError } from "@/lib/api";
import type { Hint } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const LEVELS = ["Nudge", "Pattern", "Approach"];

export function HintLadder({ problemId }: { problemId: string }) {
  const { data: hints, mutate } = useApi<Hint[]>(`/practice/hints/${problemId}`, { keepPreviousData: false });
  const [busy, setBusy] = useState(false);
  const taken = hints?.length ?? 0;

  async function next() {
    setBusy(true);
    try {
      await mutate(await api<Hint[]>(`/practice/hints/${problemId}`, { method: "POST", body: { level: taken + 1 } }), { revalidate: false });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Couldn't get a hint");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-2 rounded-2xl bg-foreground/[0.04] p-3">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-number">
        <Lightbulb className="size-3.5" /> Hints
        <span className="ml-auto font-mono font-normal text-muted-foreground">{taken} / 3</span>
      </p>
      {hints?.map((h) => (
        <motion.div key={h.level} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="text-sm">
          <span className="mr-2 font-mono text-[11px] uppercase text-comment">{LEVELS[h.level - 1]}</span>
          <span className="whitespace-pre-wrap">{h.content}</span>
        </motion.div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        {busy ? (
          <InlineLoader label="thinking" />
        ) : (
          taken < 3 && (
            <Button size="sm" variant="glass" onClick={next} disabled={!hints}>
              <Lock /> Show {LEVELS[taken].toLowerCase()}
            </Button>
          )
        )}
        <Button asChild size="sm" variant="ghost">
          <Link href={`/practice?tool=explain&problem=${problemId}`}>
            <MessageSquareQuote /> Check my approach
          </Link>
        </Button>
      </div>
    </section>
  );
}
