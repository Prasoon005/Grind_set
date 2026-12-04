# Grindset

> Grind smart. Practise DSA problems from every major platform, track your progress, and revise until the concepts stick.

**Status:** Modules 0-4 are done (foundation, question bank, tracking, code editor, AI notes). See `CLAUDE.md` for build progress and `SPEC.md` for the full v1 spec.

## Stack

Next.js 16 · TypeScript · Tailwind v4 · motion · cmdk on the frontend. FastAPI · SQLAlchemy · Alembic · PostgreSQL on the backend. JWT auth with email OTP and optional TOTP.

## Run locally

Prerequisites: Node 22+, Python 3.12+, Docker.

```bash
# 1. Database
docker compose up -d

# 2. Backend (http://localhost:8000, docs at /docs)
cd backend
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt     # macOS/Linux: .venv/bin/pip
cp .env.example .env                              # then set SECRET_KEY
.venv/Scripts/alembic upgrade head
.venv/Scripts/python -m app.seed                  # import the question bank (~1-2 min)
.venv/Scripts/uvicorn app.main:app --port 8000

# 3. Frontend (http://localhost:3000)
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

In development, signup OTP codes print in the backend terminal. Set `RESEND_API_KEY` to send real emails.

## Tests

```bash
cd backend && .venv/Scripts/python -m pytest -q
cd frontend && npx tsc --noEmit && npx eslint src
```

## What Modules 3 and 4 include

- Monaco editor (C++ / Java / Python) with DSA snippets (`pq` → min-heap, `um` → unordered_map, `bs` → binary search on answer, ...), hover help with STL / Collections / Python complexity, and Ctrl+Enter to run.
- Run with custom input (and optional expected output) on Judge0; verdict card with time and memory.
- Template vault (DSU, segment tree, Dijkstra, BFS on grid, trie included) inserted by shortcut; focus mode (full screen + Pomodoro); solve replay from automatic snapshots.
- Hinglish notes (typed or spoken) structured into Pehle kya socho / Pattern / Approach / Galti mat karna / Complexity / Similar, with an Original ↔ Structured toggle; topic cheat sheets; mistake journal with auto-classified failed runs; export to PDF.
- Voice commands from the top bar: "open graphs", "start timer", "add question", "start focus".
- AI uses Gemini's free tier when `GEMINI_API_KEY` is set; without it, everything still works in an offline mode.

## What Module 2 includes

- Status per problem (Solved / Attempted / Stuck / Revise later) from any list, with a Hinglish confidence rating (Khud se kiya → Samjha nahi).
- Problem drawer: status, confidence, a live solve timer, attempts, time spent, first-solved date, next revision date, and your own answer.
- Floating timer that follows you across pages.
- Connected accounts: paste your LeetCode or Codeforces profile link. Codeforces imports your full history (with heatmap backfill); LeetCode syncs new solves when you come back to the tab, on "Sync now", and every 4 hours.
- Dashboard: daily goal ring, streak, revision-due count, a year heatmap, solved by difficulty, recent solves.
- Confetti and a soft chime on a solve (respects the Motion and Sound settings).

## What Module 1 includes

- About 12k problems: all of LeetCode, Codeforces up to rating 2200, and the CSES problem set (titles and links only).
- 18 topics with 26 sub-patterns, e.g. DP split into 1D, 2D/Grid, Knapsack, LIS, Strings, Partition, Trees and Bitmask.
- A ladder per topic: easy → classic → hard, with curated problems first.
- Curated lists: NeetCode 150, LeetCode 75, Top Interview 150, Top 100 Liked (official LeetCode study plans), the full free LeetCode Problem Set (3,332, in LeetCode order) and CSES. More lists can be dropped in as JSON.
- Company tags for 30+ companies, from a public company-wise LeetCode frequency dataset.
- Filters: difficulty, platform, company (sorted by how often that company asks it), list, status, search by title / LeetCode # / Codeforces id.
- Add a question from any of 9 platforms by pasting a link. Details are autofilled where possible, and a link to a problem that already exists (say GFG's version of a LeetCode problem) is merged into it instead of creating a duplicate.

## What Module 0 includes

- Full database schema for all 11 modules (45 tables), with an initial Alembic migration.
- Auth: signup with email OTP verification, login, optional TOTP authenticator, refresh-token rotation with reuse detection, logout and logout-all, password reset, rate limits on auth endpoints.
- Every API route is scoped to the current user.
- UI foundation: aurora background, glass design tokens, dark/light themes, collapsible glass sidebar, top bar, a terminal-style command palette (Ctrl/Cmd + K), glass robot boot loader, spotlight/tilt cards, magnetic CTA, and a Motion on/off setting that respects reduced motion.
- Pages: landing (minimal), signup, verify, login (+ TOTP step), forgot password, dashboard (widget shells), settings (profile, theme, motion, sound, daily goal, authenticator, password).
