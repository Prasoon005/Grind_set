export type UserSettings = {
  theme: "dark" | "light" | "system";
  motion: boolean;
  sound: boolean;
  volume: number;
  daily_goal: number;
  music_on_focus: boolean;
};

export type User = {
  id: string;
  email: string;
  username: string;
  display_name: string | null;
  is_verified: boolean;
  totp_enabled: boolean;
  settings: UserSettings;
  xp: number;
  level: number;
  current_streak: number;
  longest_streak: number;
  streak_freezes: number;
  created_at: string;
};

export type Message = { message: string };

/* ---------- Module 1: question bank ---------- */
export type Difficulty = "easy" | "medium" | "hard";
export type Tier = "easy" | "classic" | "hard";
export type Platform =
  | "leetcode"
  | "codeforces"
  | "codingninjas"
  | "gfg"
  | "cses"
  | "interviewbit"
  | "codechef"
  | "hackerrank"
  | "atcoder"
  | "other";
export type ProblemStatus = "todo" | "solved" | "attempted" | "stuck" | "revise_later";

export type TopicRef = { slug: string; name: string };

export type TopicNode = {
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  total: number;
  solved: number;
  children: TopicNode[];
};

export type TopicDetail = TopicNode & {
  parent: TopicRef | null;
  tiers: { tier: Tier; total: number; solved: number }[];
  platforms: Record<string, number>;
};

export type Problem = {
  id: string;
  title: string;
  difficulty: Difficulty | null;
  tier: Tier;
  rating: number | null;
  frequency: number;
  paid: boolean;
  is_custom: boolean;
  links: { platform: Platform; url: string }[];
  topics: TopicRef[];
  companies: string[];
  lists: string[];
  status: ProblemStatus;
  confidence: number | null;
};

export type ProblemPage = { items: Problem[]; total: number; page: number; page_size: number };
export type Company = { slug: string; name: string; tier: string; problem_count: number };
export type SeedList = { slug: string; name: string; source_url: string | null; problem_count: number; solved: number };

export type ResolvedLink = {
  url: string;
  platform: Platform;
  existing_id: string | null;
  title: string;
  difficulty: Difficulty | null;
  topic_slugs: string[];
  duplicate_of: { id: string; title: string } | null;
  autofilled: boolean;
};
