"use client";

import { Brain, CalendarDays, Flame, Swords, Target } from "lucide-react";
import { SpotlightCard } from "@/components/ui/glass-card";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "Late night grind";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function Widget({
  title,
  icon: Icon,
  module,
  className,
  children,
}: {
  title: string;
  icon: React.ElementType;
  module?: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <SpotlightCard className={cn("p-5", className)}>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Icon className="size-4" /> {title}
        </h2>
        {module !== undefined && (
          <span className="rounded-md bg-foreground/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">module {module}</span>
        )}
      </div>
      {children}
    </SpotlightCard>
  );
}

/** Empty heatmap preview: 20 weeks of empty cells until tracking ships (Module 2). */
function HeatmapPreview() {
  return (
    <div className="grid grid-flow-col grid-rows-7 gap-1" aria-hidden>
      {Array.from({ length: 7 * 20 }).map((_, i) => (
        <span key={i} className="aspect-square w-full rounded-[3px] bg-foreground/[0.06]" />
      ))}
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  if (!user) return null;
  const name = user.display_name || user.username;

  return (
    <div className="space-y-6 pt-2">
      <section>
        <p className="font-mono text-xs text-comment">{"// "}{new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
          {greeting()}, <span className="text-gradient">{name}</span>.
        </h1>
        <p className="mt-2 font-mono text-sm text-muted-foreground">
          <span className="text-function">streak</span>: {user.current_streak} days · <span className="text-function">xp</span>: {user.xp} ·{" "}
          <span className="text-function">level</span>: {user.level}
        </p>
      </section>

      <div className="grid gap-4 md:grid-cols-3">
        <Widget title="Today's revision" icon={Brain} module={5} className="md:col-span-2">
          <p className="text-lg font-medium">Your revision queue lives here.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Once you start solving, Grindset brings problems back on day 1, 3, 7 and 21 so they stick.
          </p>
        </Widget>

        <Widget title="Streak" icon={Flame}>
          <p className="font-mono text-5xl font-semibold tabular-nums">{user.current_streak}</p>
          <p className="mt-1 font-mono text-xs text-muted-foreground">
            longest: {user.longest_streak} · freezes: {user.streak_freezes}
          </p>
        </Widget>

        <Widget title="Activity" icon={CalendarDays} module={2} className="md:col-span-2">
          <HeatmapPreview />
        </Widget>

        <Widget title="Daily goal" icon={Target}>
          <p className="font-mono text-5xl font-semibold tabular-nums">
            0<span className="text-2xl text-muted-foreground">/{user.settings.daily_goal}</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">problems today · change it in Settings</p>
        </Widget>

        <Widget title="Weak topics" icon={Target} module={9}>
          <p className="text-sm text-muted-foreground">Solve a few problems and your weakest topics show up here.</p>
        </Widget>

        <Widget title="Upcoming contests" icon={Swords} module={9} className="md:col-span-2">
          <p className="text-sm text-muted-foreground">Codeforces, LeetCode and CodeChef contests, with reminders.</p>
        </Widget>
      </div>
    </div>
  );
}
