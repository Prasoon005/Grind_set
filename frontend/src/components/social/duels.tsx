"use client";

/** 1v1 race: same unseen problem, first to solve wins. */
import { Check, Code2, Flag, Swords } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DifficultyBadge, PlatformLink } from "@/components/problems/badges";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { Skeleton } from "@/components/ui/loaders";
import { PopoverSelect } from "@/components/ui/popover-select";
import { api } from "@/lib/api";
import { confetti } from "@/lib/feedback";
import { formatDuration, useTrack } from "@/lib/tracking";
import type { Difficulty, Duel } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";
import { Avatar, displayName, fail, useFriends } from "./people";

function Countdown({ seconds }: { seconds: number }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const endsAt = Date.now() + seconds * 1000;
    const t = setInterval(() => setLeft(Math.max(0, Math.round((endsAt - Date.now()) / 1000))), 500);
    return () => clearInterval(t);
  }, [seconds]);
  return (
    <span className={cn("font-mono text-3xl font-semibold tabular-nums", left < 300 && "text-destructive")} role="timer">
      {formatDuration(left, true)}
    </span>
  );
}

const OUTCOME: Record<string, string> = { declined: "declined", expired: "expired", pending: "waiting" };

function Card({ duel, act }: { duel: Duel; act: (path: string, solved?: boolean) => void }) {
  const name = displayName(duel.opponent);
  if (duel.status === "active" && duel.problem)
    return (
      <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}>
        <GlassCard className="space-y-4 border-2 !border-primary/50 p-6">
          <div className="flex flex-wrap items-center gap-3">
            <Swords className="size-6 text-primary" />
            <p className="mr-auto font-semibold">Live duel vs {name}</p>
            <Countdown seconds={duel.seconds_left} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="mr-auto text-2xl font-semibold tracking-tight">{duel.problem.title}</h3>
            <DifficultyBadge difficulty={duel.problem.difficulty} />
          </div>
          <div className="flex flex-wrap gap-2">
            {duel.problem.links.map((l) => (
              <PlatformLink key={l.url} platform={l.platform} url={l.url} />
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="glass">
              <Link href={`/editor?problem=${duel.problem.id}`}>
                <Code2 /> Open in editor
              </Link>
            </Button>
            <Button onClick={() => act(`/duels/${duel.id}/solved`, true)}>
              <Check /> I solved it
            </Button>
            <Button variant="ghost" className="ml-auto" onClick={() => toast("Give up? Your opponent wins.", { action: { label: "Give up", onClick: () => act(`/duels/${duel.id}/forfeit`) } })}>
              <Flag /> Give up
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">Honour system: press it only after the original platform says Accepted.</p>
        </GlassCard>
      </motion.div>
    );

  const result = duel.status === "finished" ? (duel.won ? "You won 🏆" : "They won") : duel.status === "pending" && duel.incoming ? "challenge!" : OUTCOME[duel.status];
  return (
    <GlassCard className="flex flex-wrap items-center gap-3 p-4">
      <Avatar user={duel.opponent} size={32} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">
          {duel.incoming ? `${name} challenged you` : `You challenged ${name}`}
        </p>
        <p className="truncate font-mono text-[11px] text-muted-foreground">
          {duel.difficulty} · {duel.problem?.title ?? "problem hidden until it starts"}
        </p>
      </div>
      {duel.status === "pending" ? (
        <>
          {duel.incoming && (
            <Button size="sm" onClick={() => act(`/duels/${duel.id}/accept`)}>
              Accept &amp; start
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => act(`/duels/${duel.id}/decline`)}>
            {duel.incoming ? "Decline" : "Cancel"}
          </Button>
        </>
      ) : (
        <span className={cn("font-mono text-xs", duel.won ? "text-string" : "text-muted-foreground")}>{result}</span>
      )}
    </GlassCard>
  );
}

export function DuelsTab({ withFriend }: { withFriend: string | null }) {
  const { data: duels, mutate } = useApi<Duel[]>("/duels", { refreshInterval: 10_000, revalidateOnMount: true });
  const { data: friends } = useFriends();
  const { refresh } = useTrack();
  const [friend, setFriend] = useState<string | null>(withFriend);
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [busy, setBusy] = useState(false);

  async function act(path: string, solved?: boolean) {
    try {
      const d = await api<Duel>(path, { method: "POST" });
      if (d.won && solved) void confetti(undefined, true);
      await mutate();
      void refresh();
    } catch (e) {
      fail(e);
      void mutate();
    }
  }

  async function challenge() {
    setBusy(true);
    try {
      await api<Duel>("/duels", { method: "POST", body: { friend_id: friend, difficulty } });
      await mutate();
      toast.success("Challenge sent");
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(360px,440px)_minmax(0,1fr)]">
      <GlassCard className="relative z-10 space-y-3 p-5 xl:sticky xl:top-20">
        <h2 className="font-semibold tracking-tight">New duel</h2>
        <div className="flex flex-wrap items-center gap-2">
          <PopoverSelect className="min-w-48 flex-1" value={friend} onChange={setFriend} options={(friends?.friends ?? []).map((f) => ({ value: f.user.id, label: displayName(f.user) }))} placeholder="Pick a friend" searchable />
          <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)} aria-label="Difficulty" className="h-9 rounded-full border border-input bg-[var(--background)] px-3 text-sm">
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
          <Button onClick={challenge} loading={busy} disabled={!friend}>
            {!busy && <Swords />} Challenge
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">A problem neither of you has solved, 60 minutes, first to solve wins 30 XP.</p>
      </GlassCard>
      <div className="min-w-0 space-y-3">
      {!duels ? (
        <Skeleton className="h-40 rounded-3xl" />
      ) : duels.length === 0 ? (
        <p className="py-8 text-center font-mono text-sm text-muted-foreground">{"> no duels yet."}</p>
      ) : (
        duels.map((d) => <Card key={d.id} duel={d} act={act} />)
      )}
      </div>
    </div>
  );
}
