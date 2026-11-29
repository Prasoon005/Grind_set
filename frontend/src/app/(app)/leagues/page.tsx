"use client";

import { Swords, Trophy, Users, Zap } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { DuelsTab } from "@/components/social/duels";
import { FriendsTab, LeagueTab } from "@/components/social/people";
import { ProgressTab } from "@/components/social/progress";
import { useAuth } from "@/lib/auth";
import type { Inbox } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

const TABS = [
  ["progress", "Progress", Zap],
  ["league", "Leagues", Trophy],
  ["friends", "Friends", Users],
  ["duels", "Duels", Swords],
] as const;

function SocialView() {
  const { user } = useAuth();
  const params = useSearchParams();
  const { data: inbox } = useApi<Inbox>("/social/inbox");
  if (!user) return null;
  const tab = TABS.find(([id]) => id === params.get("tab"))?.[0] ?? "progress";
  const counts: Record<string, number> = { friends: (inbox?.friend_requests ?? 0) + (inbox?.messages ?? 0) + (inbox?.shares ?? 0), duels: inbox?.duels ?? 0 };

  return (
    <div className="space-y-5 pt-2">
      <section>
        <p className="font-mono text-xs text-comment">{"// grind together"}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
          Leagues. <span className="text-gradient">Better together.</span>
        </h1>
      </section>
      <nav className="flex gap-1 overflow-x-auto">
        {TABS.map(([id, label, Icon]) => (
          <Link key={id} href={`/leagues?tab=${id}`} replace scroll={false} aria-current={tab === id ? "page" : undefined} className={cn("relative flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm transition-colors", tab === id ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
            {tab === id && <motion.span layoutId="social-tab" className="absolute inset-0 rounded-full bg-primary shadow-[0_6px_24px_-6px_var(--primary)]" transition={{ type: "spring", stiffness: 450, damping: 36 }} />}
            <Icon className="relative size-4" />
            <span className="relative">{label}</span>
            {!!counts[id] && <span className="relative rounded-full bg-destructive px-1.5 font-mono text-[10px] text-white">{counts[id]}</span>}
          </Link>
        ))}
      </nav>
      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
          {tab === "progress" && <ProgressTab />}
          {tab === "league" && <LeagueTab />}
          {tab === "friends" && <FriendsTab chatWith={params.get("chat")} />}
          {tab === "duels" && <DuelsTab key={params.get("with") ?? "none"} withFriend={params.get("with")} />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export default function LeaguesPage() {
  return (
    <Suspense>
      <SocialView />
    </Suspense>
  );
}
