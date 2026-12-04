"use client";

/** Today's quests, and the rank you're working towards. */
import { ArrowRight, Check, Swords } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect } from "react";
import { toast } from "sonner";
import { useGameProfile } from "@/components/social/watcher";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { useAuth } from "@/lib/auth";
import { chime, confetti } from "@/lib/feedback";
import { dailyQuests, nextRank, rankFor } from "@/lib/personalise";
import type { Summary } from "@/lib/types";
import { cn } from "@/lib/utils";

export function DailyQuests({ summary }: { summary: Summary }) {
  const { user } = useAuth();
  const { data: game } = useGameProfile();
  const quests = dailyQuests(summary);
  const done = quests.filter((q) => q.value >= q.target).length;
  const all = done === quests.length;
  const key = user ? `grindset:quests:${user.id}:${summary.today.day}` : null;
  const settings = user?.settings;

  // Celebrate a full clear once a day.
  useEffect(() => {
    if (!all || !key || localStorage.getItem(key)) return;
    localStorage.setItem(key, "1");
    toast.success("All quests cleared. Outstanding work today!");
    chime(settings);
    void confetti(undefined, true);
  }, [all, key]); // eslint-disable-line react-hooks/exhaustive-deps -- once per day

  const upcoming = game ? nextRank(game.level) : null;

  return (
    <GlassCard className="p-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Swords className="size-4" /> Daily quests
        </h2>
        <span className={cn("figures rounded-full px-2 py-0.5 text-xs font-semibold", all ? "bg-string/20 text-string" : "bg-foreground/[0.06] text-muted-foreground")}>
          {done}/{quests.length}
        </span>
        {game && (
          <Link href="/leagues" className="ml-auto text-sm text-muted-foreground hover:text-foreground">
            <span className="font-semibold text-foreground">{rankFor(game.level)}</span>, level <span className="figures">{game.level}</span>
            {upcoming && (
              <span className="hidden sm:inline">
                . Next rank: {upcoming.name} at level <span className="figures">{upcoming.level}</span>
              </span>
            )}
          </Link>
        )}
      </div>
      <ul className="grid gap-3 sm:grid-cols-3">
        {quests.map((q) => {
          const complete = q.value >= q.target;
          return (
            <motion.li key={q.id} layout className={cn("rounded-xl border p-3.5", complete ? "border-string/40 bg-string/[0.08]" : "border-[var(--glass-border)] bg-foreground/[0.03]")}>
              <p className="flex items-center gap-2 text-sm font-medium">
                {complete && <Check className="size-4 text-string" aria-label="Complete" />}
                {q.title}
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-foreground/10">
                <motion.div className={cn("h-full rounded-full", complete ? "bg-string" : "bg-primary")} initial={{ width: 0 }} animate={{ width: `${Math.min(100, (q.value / q.target) * 100)}%` }} />
              </div>
              <div className="mt-2 flex items-center justify-between">
                <span className="figures text-xs text-muted-foreground">
                  {Math.min(q.value, q.target)}/{q.target}
                </span>
                {!complete && (
                  <Button asChild size="sm" variant="ghost">
                    <Link href={q.href}>
                      {q.action} <ArrowRight className="size-3.5" />
                    </Link>
                  </Button>
                )}
              </div>
            </motion.li>
          );
        })}
      </ul>
    </GlassCard>
  );
}
