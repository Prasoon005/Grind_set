export type UserSettings = {
  theme: "dark" | "light" | "system";
  motion: boolean;
  sound: boolean;
  volume: number;
  daily_goal: number;
  music_on_focus: boolean;
  timezone?: string;
  invisible?: boolean;
  show_activity?: boolean;
  tour_version?: number;
  narration?: boolean;
  ui_sounds?: boolean;
  voice_name?: string;
  speech_rate?: number;
  accent?: "violet" | "ocean" | "emerald" | "sunset" | "rose" | "gold";
  hidden_widgets?: ("quests" | "goal" | "streak" | "due" | "activity" | "solved" | "recent" | "accounts")[];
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

/* ---------- Module 2: tracking ---------- */
export type TrackState = {
  problem_id: string;
  status: ProblemStatus;
  confidence: number | null;
  attempts: number;
  total_time_seconds: number;
  first_solved_at: string | null;
  last_solved_at: string | null;
  next_review_at: string | null;
  own_answer: string | null;
  synced_from: string | null;
};
export type Streak = { current: number; longest: number; freezes: number };
export type TrackResult = { state: TrackState; today_solved: number; daily_goal: number; streak: Streak };
export type Timer = { problem_id: string; problem_title: string; started_at: string; elapsed_seconds: number };
export type Summary = {
  today: { day: string; solved: number; revised: number; minutes: number };
  daily_goal: number;
  streak: Streak;
  counts: Record<string, number>;
  solved_by_difficulty: Record<string, number>;
  total_minutes: number;
  due_for_revision: number;
  recent: { id: string; title: string; difficulty: Difficulty | null; solved_at: string | null; confidence: number | null }[];
};
export type HeatDay = { day: string; solved: number; revised: number; minutes: number };
export type PlatformAccount = { platform: Platform; handle: string; last_synced_at: string | null; sync_status: string | null; sync_error: string | null };
export type SyncResult = { platform: Platform; found: number; new: number; not_in_bank: number; error: string | null };

/* ---------- Modules 3-4: editor + notes ---------- */
export type Lang = "cpp" | "java" | "python";
export type RunResult = {
  submission_id: string;
  status: string;
  status_id: number;
  accepted: boolean;
  matched_expected: boolean | null;
  stdout: string | null;
  stderr: string | null;
  compile_output: string | null;
  time_ms: number | null;
  memory_kb: number | null;
  language_name: string;
  mistake: Mistake | null;
};
export type CodeTemplate = { id: string; name: string; shortcut: string; language: Lang; code: string; description: string | null };
export type Snapshot = { language: Lang; code: string; offset_ms: number; created_at: string };
export type MistakeCategory = "off_by_one" | "overflow" | "wrong_pattern" | "edge_case" | "tle" | "other";
export type Mistake = { id: string; problem_id: string | null; problem_title: string | null; category: MistakeCategory; description: string; source: string; created_at: string };
export type MistakeStats = { total: number; by_category: Record<MistakeCategory, number>; by_source: Record<string, number>; top_problems: { id: string; title: string; count: number }[] };
export type Structured = {
  pehle_kya_socho: string;
  pattern: string;
  approach: { brute: string; better: string; optimal: string };
  galti_mat_karna: string[];
  complexity: string;
  similar: string[];
};
export type Note = {
  id: string;
  problem_id: string | null;
  problem_title: string | null;
  topic_slug: string | null;
  raw_text: string;
  source: "text" | "voice";
  structured: Structured | null;
  engine: string | null;
  code_snippet: string | null;
  code_language: Lang | null;
  created_at: string;
  updated_at: string;
};
export type CheatSheet = { topic_slug: string; topic_name: string; content_md: string; note_count: number; engine: string | null; updated_at: string };
export type AiStatus = { enabled: boolean; engine: string; daily_limit: number; used_today: number };

/* ---------- Module 5: revision ---------- */
export type RevisionMode = "revise2" | "spaced" | "revise_only" | "topic" | "fill_blanks" | "bug_hunt" | "pattern_flash";
export type RevisionResult = "remembered" | "partial" | "forgot";
export type RevisionProblem = { id: string; title: string; difficulty: Difficulty | null; links: { platform: Platform; url: string }[] };
export type QueueItem = { problem: RevisionProblem; reasons: string[]; confidence: number | null; last_solved_at: string | null; review_count: number; srs_stage: number };
export type Reveal = {
  notes: { id: string; raw_text: string; structured: Structured | null }[];
  own_answer: string | null;
  code: { code: string; language: Lang; source: "accepted" | "note" | "answer" } | null;
  mistakes: string[];
  topics: TopicRef[];
};
export type ReviewResult = { srs_stage: number; next_review_at: string | null; mastered: boolean; revised_today: number; streak: number };
export type RevisionOverview = {
  pool: number;
  due: number;
  mastered: number;
  revised_today: number;
  retention_30d: number | null;
  reviews_30d: number;
  upcoming: { day: string; count: number }[];
  streak: number;
  recent: { problem_id: string; title: string; mode: RevisionMode; result: RevisionResult; at: string }[];
};
export type CodeProblem = { problem: RevisionProblem; language: Lang; lines: number; source: string };
export type BlanksChallenge = { problem: RevisionProblem; language: Lang; source: string; lines: (string | null)[]; blanks: number[] };
export type BlanksCheck = { results: { line: number; expected: string; correct: boolean }[]; suggested: RevisionResult };
export type BugHunt = { challenge_id: string; problem: RevisionProblem; language: Lang; code: string; bug_count: number; engine: string };
export type BugHuntCheck = { found: number; total: number; result: RevisionResult; bugs: { line: number; original: string; explanation: string; found: boolean }[] };
export type FlashCard = { problem: RevisionProblem; options: TopicRef[] };
export type FlashAnswer = { correct: boolean; patterns: TopicRef[] };

/* ---------- statements ---------- */
export type Example = { input: string; output: string };
export type Statement = { body: string; examples: Example[]; source: "user" | "cses"; source_url: string | null };
export type StatementResult = { statement: Statement | null; error: string | null };

/* ---------- Module 6: practice ---------- */
export type PracticeProblem = { id: string; title: string; difficulty: Difficulty | null; links: { platform: Platform; url: string }[] };
export type Contest = {
  id: string;
  status: "active" | "finished" | "abandoned";
  duration_minutes: number;
  started_at: string;
  seconds_left: number;
  problems: { problem: PracticeProblem; solved: boolean; solved_at_seconds: number | null; attempts: number }[];
  report: {
    solved: number;
    total: number;
    seconds_used: number;
    headline: string;
    problems: { problem_id: string; solved: boolean; took_seconds: number | null; attempts: number; hints: number }[];
  } | null;
};
export type ContestSummary = { id: string; started_at: string; duration_minutes: number; solved: number; total: number };
export type Hint = { level: number; content: string };
export type Explain = { verdict: "correct" | "partly" | "wrong" | "unsure"; feedback: string; missing: string[]; complexity: string; engine: string };
export type InterviewScorecard = {
  problem_solving: number;
  communication: number;
  code_quality: number;
  complexity_analysis: number;
  verdict: string;
  summary: string;
  strengths: string[];
  improvements: string[];
  engine: string;
};
export type Interview = {
  id: string;
  status: "active" | "finished" | "abandoned";
  problem: PracticeProblem | null;
  transcript: { role: "interviewer" | "candidate"; text: string; code: string | null }[];
  scorecard: InterviewScorecard | null;
  created_at: string;
};
export type InterviewSummary = { id: string; title: string; status: string; verdict: string | null; created_at: string };
export type Tle = { target_complexity: string; reason: string; code_complexity: string; will_tle: boolean | null; advice: string; engine: string };
export type EdgeCases = { cases: { input: string; why: string }[]; generator: string; engine: string };
export type StressCase = {
  seed: number;
  input: string;
  solution_output: string | null;
  brute_output: string | null;
  match: boolean | null;
  failed: { program: string; verdict: string; detail: string } | null;
};

/* ---------- Module 7: company prep ---------- */
export type CompanyCard = {
  slug: string;
  name: string;
  tier: "product" | "service" | "startup";
  source: "reported" | "practice";
  questions: number;
  reported: number;
  solved: number;
  readiness: number;
};
export type CompanyTopic = { slug: string; name: string; share: number; solved: number; target: number; score: number };
export type CompanyDetail = CompanyCard & { difficulty: Record<Difficulty, number>; topics: CompanyTopic[]; weak: CompanyTopic[] };
export type PlanItem = { id: string; title: string; difficulty: Difficulty | null; done: boolean };
export type PlanDay = { day: number; date: string; topic: string | null; topic_name: string | null; problems: PlanItem[]; revise: PlanItem[] };
export type Plan = {
  id: string;
  company: string | null;
  company_name: string | null;
  interview_date: string;
  days_left: number;
  today: string;
  total: number;
  completed: number;
  days: PlanDay[];
};
export type OaNote = { id: string; title: string; content: string; updated_at: string };

/* ---------- Module 8: gamification and social ---------- */
export type Badge = {
  slug: string;
  name: string;
  description: string;
  kind: "topic" | "streak" | "milestone" | "special";
  icon: string | null;
  earned_at: string | null;
  boss_problem_id: string | null;
  boss_title: string | null;
};
export type GameProfile = {
  xp: number;
  level: number;
  level_floor: number;
  next_level_at: number;
  week_xp: number;
  streak: number;
  freezes: number;
  max_freezes: number;
  badges: Badge[];
  new_badges: string[];
  recent: { reason: string; amount: number; at: string; title: string | null }[];
};
export type PublicUser = { id: string; username: string; display_name: string | null; level: number; xp: number; streak: number };
export type FriendEntry = { request_id: string; user: PublicUser; unread: number; online: boolean; activity: string | null };
export type Friends = { friends: FriendEntry[]; incoming: FriendEntry[]; outgoing: FriendEntry[] };
export type ChatMessage = { id: string; sender_id: string; body: string; created_at: string; read_at: string | null };
export type SharedProblem = { id: string; from_user: PublicUser; problem_id: string; title: string; difficulty: Difficulty | null; message: string | null; unread: boolean; at: string };
export type Inbox = { friend_requests: number; messages: number; shares: number; duels: number };
export type LeagueSummary = { id: string; name: string; members: number; owner: boolean };
export type League = {
  id: string;
  name: string;
  invite_code: string;
  owner: boolean;
  week_start: string;
  week_ends: string;
  rows: { rank: number; user: PublicUser; week_xp: number; me: boolean }[];
};
export type Duel = {
  id: string;
  status: "pending" | "active" | "finished" | "declined" | "expired";
  opponent: PublicUser;
  incoming: boolean;
  problem: { id: string; title: string; difficulty: Difficulty | null; links: { platform: Platform; url: string }[] } | null;
  difficulty: Difficulty | null;
  seconds_left: number;
  won: boolean | null;
  created_at: string;
};

/* ---------- Module 9: analytics and extras ---------- */
export type TopicStat = { slug: string; name: string; solved: number; strength: number; avg_minutes: number | null; timed: number };
export type Analytics = {
  total_solved: number;
  topics: TopicStat[];
  radar: TopicStat[];
  difficulty: Record<string, number>;
  platforms: { platform: string; solved: number }[];
  weekly: { week: string; solved: number }[];
  suggestions: { slug: string; name: string; text: string; reason: string }[];
};
export type ContestEvent = {
  id: string;
  platform: Platform;
  name: string;
  start_time: string;
  duration_seconds: number;
  url: string | null;
  running: boolean;
  remind_minutes: number | null;
};
export type Calendar = { upcoming: ContestEvent[]; past: ContestEvent[]; unavailable: string[] };
export type UpsolveItem = { id: string; problem_id: string; title: string; difficulty: Difficulty | null; contest: string | null; done: boolean };
export type VideoLink = { id: string; problem_id: string | null; url: string; title: string; timestamps: { t: number; label: string }[]; notes: string | null };
export type GateQuestion = { id: string; year: number; paper: string; number: number; topic: string; marks: number; note: string | null; status: ProblemStatus };

/* ---------- focus rooms + notifications ---------- */
export type RoomSummary = { id: string; name: string; owner: boolean; host: string; members: number; joined: boolean; problem: string | null };
export type Room = {
  id: string;
  name: string;
  owner: boolean;
  joined: boolean;
  problem: { id: string; title: string; difficulty: Difficulty | null; links: { platform: Platform; url: string }[] } | null;
  members: { user_id: string; username: string; name: string; status: string; away: boolean; sealed: boolean; approach: string | null; owner: boolean; sharing: boolean; asked: boolean }[];
  messages: { id: string; user_id: string | null; name: string | null; body: string; at: string }[];
  seconds_left: number;
  timer_label: string | null;
  round: number;
  revealed: boolean;
  invited: string[];
  requests: { user_id: string; name: string }[];
};
export type SharedCode = { code: string; language: Lang; line: number; version: number; name: string };
export type Notice = { id: string; kind: "friend" | "message" | "share" | "duel" | "room" | "revision" | "contest"; title: string; detail: string; href: string; at: string | null };
