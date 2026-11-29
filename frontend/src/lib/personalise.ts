/** Ranks, unlockable accent colours and daily quests: the game-like layer over real progress. */
import type { Summary, UserSettings } from "./types";

export const RANKS = [
  { level: 1, name: "Rookie" },
  { level: 3, name: "Coder" },
  { level: 5, name: "Solver" },
  { level: 8, name: "Strategist" },
  { level: 12, name: "Expert" },
  { level: 18, name: "Master" },
  { level: 25, name: "Grandmaster" },
];

export const rankFor = (level: number) => [...RANKS].reverse().find((r) => level >= r.level)?.name ?? RANKS[0].name;
export const nextRank = (level: number) => RANKS.find((r) => r.level > level) ?? null;

export type Accent = NonNullable<UserSettings["accent"]>;

/** Colours live in globals.css under html[data-accent]. */
export const ACCENTS: { id: Accent; name: string; level: number; swatch: string }[] = [
  { id: "violet", name: "Violet", level: 1, swatch: "#a78bfa" },
  { id: "ocean", name: "Ocean", level: 2, swatch: "#38bdf8" },
  { id: "emerald", name: "Emerald", level: 3, swatch: "#34d399" },
  { id: "sunset", name: "Sunset", level: 5, swatch: "#fb923c" },
  { id: "rose", name: "Rose", level: 8, swatch: "#fb7185" },
  { id: "gold", name: "Gold", level: 12, swatch: "#fbbf24" },
];

export const WIDGETS = [
  ["quests", "Daily quests"],
  ["goal", "Daily goal"],
  ["streak", "Streak"],
  ["due", "Due for revision"],
  ["activity", "Activity heatmap"],
  ["solved", "Solved breakdown"],
  ["recent", "Recent solves"],
  ["accounts", "Connected accounts"],
] as const;
export type WidgetId = (typeof WIDGETS)[number][0];

export type Quest = { id: string; title: string; value: number; target: number; href: string; action: string };

/** Today's three quests, measured from what you actually did today. */
export function dailyQuests(s: Summary): Quest[] {
  return [
    { id: "solve", title: `Solve ${s.daily_goal} ${s.daily_goal === 1 ? "problem" : "problems"}`, value: s.today.solved, target: s.daily_goal, href: "/topics", action: "Pick a topic" },
    { id: "revise", title: "Revise 2 problems", value: s.today.revised, target: 2, href: "/revise?mode=revise2", action: "Revise 2" },
    { id: "focus", title: "Put in 20 focused minutes", value: s.today.minutes, target: 20, href: "/editor?focus=1", action: "Focus mode" },
  ];
}
