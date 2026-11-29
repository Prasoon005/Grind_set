"use client";

/** App-wide: live connection, badge/level-up celebrations, and the XP chip in the top bar. */
import { Zap } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { AnimatedNumber } from "@/components/problems/progress-ring";
import { useAuth } from "@/lib/auth";
import { chime, confetti } from "@/lib/feedback";
import { useRealtime } from "@/lib/realtime";
import type { GameProfile } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export const useGameProfile = () => useApi<GameProfile>("/game/profile", { revalidateOnFocus: true });

export function GameWatcher() {
  useRealtime();
  const { user } = useAuth();
  const { data } = useGameProfile();
  const level = useRef<number | null>(null);
  const settings = user?.settings;

  useEffect(() => {
    if (!data) return;
    const levelled = level.current !== null && data.level > level.current;
    level.current = data.level;
    if (!data.new_badges.length && !levelled) return;
    // Many at once means history being counted for the first time: one summary, not a wall of toasts.
    if (data.new_badges.length > 2) toast.success(`${data.new_badges.length} badges unlocked 🏅`);
    else data.new_badges.forEach((name) => toast.success(`Badge unlocked: ${name} 🏅`, { id: name }));
    if (levelled) toast.success(`Level ${data.level}! ⚡`, { id: `level-${data.level}` });
    chime(settings);
    void confetti(undefined, true);
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps -- once per new profile, not on settings changes

  return null;
}

export function XpChip() {
  const { data } = useGameProfile();
  if (!data) return null;
  const pct = Math.min(100, ((data.xp - data.level_floor) / (data.next_level_at - data.level_floor)) * 100);
  return (
    <Link href="/leagues" className="glass hidden h-9 shrink-0 items-center gap-2 rounded-full px-3 font-mono text-xs sm:flex" title={`${data.xp} XP · ${data.next_level_at - data.xp} to level ${data.level + 1}`}>
      <Zap className="size-3.5 text-number" />
      <span className="font-semibold">Lv {data.level}</span>
      <span className="h-1.5 w-10 overflow-hidden rounded-full bg-foreground/10">
        <span className="block h-full rounded-full bg-number transition-[width] duration-700" style={{ width: `${pct}%` }} />
      </span>
      <AnimatedNumber value={data.xp} className="text-muted-foreground" />
    </Link>
  );
}
