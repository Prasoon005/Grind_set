import { createElement } from "react";
import {
  ArrowLeftRight,
  Binary,
  Braces,
  GitBranch,
  Grid3x3,
  Layers,
  Link2,
  type LucideIcon,
  Network,
  PanelsTopLeft,
  Quote,
  Ruler,
  Search,
  Sigma,
  SortAsc,
  Triangle,
  Type,
  Undo2,
  Zap,
} from "lucide-react";
import type { Difficulty, Platform, ProblemStatus, Tier } from "./types";

/** Platform names as text (spec: no logos), each with a syntax-palette colour. */
export const PLATFORMS: Record<Platform, { label: string; short: string; color: string }> = {
  leetcode: { label: "LeetCode", short: "LC", color: "#f5a524" },
  codeforces: { label: "Codeforces", short: "CF", color: "#5b8def" },
  codingninjas: { label: "Code360", short: "CN", color: "#f97316" },
  gfg: { label: "GFG", short: "GFG", color: "#22c55e" },
  cses: { label: "CSES", short: "CSES", color: "#a78bfa" },
  interviewbit: { label: "InterviewBit", short: "IB", color: "#38bdf8" },
  codechef: { label: "CodeChef", short: "CC", color: "#c08457" },
  hackerrank: { label: "HackerRank", short: "HR", color: "#2ec866" },
  atcoder: { label: "AtCoder", short: "AC", color: "#94a3b8" },
  other: { label: "Other", short: "•", color: "#94a3b8" },
};

export const FILTER_PLATFORMS: Platform[] = ["leetcode", "codeforces", "cses", "gfg", "codingninjas", "interviewbit", "codechef"];

export const DIFFICULTY: Record<Difficulty, { label: string; className: string }> = {
  easy: { label: "Easy", className: "text-string bg-string/10 border-string/25" },
  medium: { label: "Medium", className: "text-number bg-number/10 border-number/25" },
  hard: { label: "Hard", className: "text-destructive bg-destructive/10 border-destructive/25" },
};

export const TIERS: Record<Tier, { label: string; hint: string; color: string }> = {
  easy: { label: "Easy", hint: "warm up the pattern", color: "var(--syntax-string)" },
  classic: { label: "Classic", hint: "the ones interviews love", color: "var(--syntax-function)" },
  hard: { label: "Hard", hint: "boss level", color: "var(--syntax-keyword)" },
};

export const STATUS: Record<ProblemStatus, { label: string; dot: string }> = {
  todo: { label: "Todo", dot: "bg-foreground/20" },
  solved: { label: "Solved", dot: "bg-string shadow-[0_0_10px_var(--syntax-string)]" },
  attempted: { label: "Attempted", dot: "bg-number" },
  stuck: { label: "Stuck", dot: "bg-destructive" },
  revise_later: { label: "Revise later", dot: "bg-keyword" },
};

const TOPIC_ICONS: Record<string, LucideIcon> = {
  brackets: Braces,
  arrows: ArrowLeftRight,
  window: PanelsTopLeft,
  search: Search,
  quote: Quote,
  link: Link2,
  layers: Layers,
  undo: Undo2,
  tree: GitBranch,
  triangle: Triangle,
  zap: Zap,
  network: Network,
  grid: Grid3x3,
  text: Type,
  binary: Binary,
  sigma: Sigma,
  sort: SortAsc,
  ruler: Ruler,
};

/** Renders a topic icon by name (a component, so it is not recreated during render). */
export function TopicIcon({ name, className }: { name: string | null | undefined; className?: string }) {
  return createElement(TOPIC_ICONS[name ?? ""] ?? Braces, { className });
}

/** Stable accent per topic from the syntax palette. */
const ACCENTS = ["var(--syntax-function)", "var(--syntax-keyword)", "var(--syntax-string)", "var(--syntax-number)"];
export const topicAccent = (i: number) => ACCENTS[i % ACCENTS.length];

export const fmt = new Intl.NumberFormat();
