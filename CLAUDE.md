# Grindset

Full-stack DSA practice + revision platform. **`SPEC.md` is the source of truth**: read it before working on a module.

## Build progress (spec §7 order, one module at a time; commit after each)

- [x] Module 0: Foundation (schema for all modules, auth, base layout, theme)
- [x] Module 1: Question bank
- [x] Module 2: Tracking
- [x] Module 3: Code editor
- [x] Module 4: AI notes
- [x] Module 5: Revision engine
- [x] Module 6: Practice and interview
- [x] Module 7: Company prep
- [x] Module 8: Gamification and social
- [x] Module 9: Analytics and extras
- [ ] Module 10: Browser extension
- [x] Landing page + polish
- [ ] Deploy

When a module ships, tick it here and bump `SHIPPED_MODULE` in `frontend/src/components/layout/nav.ts` so its nav items turn on.

## Layout

- `backend/`: FastAPI + SQLAlchemy 2 + Alembic. `app/{api,models,schemas,services,core}`.
  - The whole schema (all modules) already exists in `app/models/` and the initial migration. Extend it with new Alembic revisions; don't recreate tables.
  - Enums are stored as VARCHAR (`str_enum` in `models/base.py`) so adding values doesn't need a type migration.
  - Models stay portable (generic `Uuid`/`JSON`): Postgres in dev/prod, SQLite in-memory for tests.
- `frontend/`: Next.js 16 (App Router, Cache Components on) + Tailwind v4 + motion + cmdk.
  - **Next 16 differs from older Next.js**: read `frontend/AGENTS.md` and `node_modules/next/dist/docs/` before using unfamiliar APIs.
  - Shared UI lives in `src/components/ui` (GlassCard, SpotlightCard, MagneticButton, loaders, OtpInput, Switch, Button, Input).
  - Design tokens and the glass recipe are in `src/app/globals.css` (`glass`, `glass-strong`, `skeleton`, `text-gradient`, syntax colours `text-keyword/string/function`).
  - `(app)` routes are client-rendered behind `AppShell` (wrapped in `<Suspense>` because it reads the pathname); pages must render `null` until `useAuth().user` exists.
  - Data fetching: `useApi` / `useApiPages` (SWR) in `src/lib/use-api.ts`. List filters live in the URL (`components/problems/use-filters.ts`).
  - `/topics/[slug]` is prerendered from `src/lib/topic-slugs.ts`, generated from `backend/app/seed_data/topics.py`. Regenerate it when topics change.

## Question bank (Module 1)

- `python -m app.seed` imports everything (idempotent, about 1-2 min): topics, companies, LeetCode (GraphQL), Codeforces (API, rating 2200 or below), CSES, NeetCode 150, LeetCode study plans + free problem set (`leetcode-lists`), company tags (public GitHub dataset), and popularity scores. Run single steps with `python -m app.seed neetcode lists`.
- Extra curated lists (Striver A2Z, Love Babbar 450...): JSON files in `backend/app/seed_data/lists/` (format in its README).
- Sub-patterns are inferred from tags + title patterns (`infer_subpatterns` in `problem_service.py`); a sub-pattern always implies its parent topic.
- Custom problems are private to their creator; links a user adds to a shared problem (`problem_links.added_by_id`) are visible only to them.

## Tracking (Module 2)

- `tracking_service.py`: status/confidence/timer; days are in the user's timezone (`settings.timezone`, set automatically from the browser); streaks are always recomputed from `activity_days`.
- `sync_service.py`: Codeforces imports full accepted history; LeetCode's public API only exposes the ~20 most recent accepted submissions, so sync runs on link, when the user returns to the tab (`AutoSync`, at most every 45 s), on "Sync now", and every 4 h (APScheduler, `app/core/scheduler.py`). One sync per user at a time (lock).
- Frontend: `lib/tracking.tsx` (optimistic override store, `useTrack`, timer context), `components/tracking/*` (status control, drawer, timer pill, heatmap, connected accounts), `lib/feedback.ts` (confetti + WebAudio chime, respects Motion/Sound settings).

## Editor + notes (Modules 3-4)

- Code runs on Judge0 via `judge_service.py` (default: free public https://ce.judge0.com, no key). Failed runs on a problem are auto-classified into the mistake journal (deduped per verdict per 30 min).
- **All AI goes through `ai_service.py`** (Gemini REST with JSON schema). Without `GEMINI_API_KEY` every AI feature uses a local heuristic and says "offline"; with a key, failures fall back automatically. Calls are logged in `ai_requests` (daily limit `AI_DAILY_LIMIT`).
- Frontend: Monaco via `@monaco-editor/react` (`components/editor/*`; snippets + STL/Collections hover docs in `lib/editor/snippets.ts`; template vault registered as completions). Voice: `lib/voice.ts` (Web Speech API, Chrome/Edge) for voice notes and top-bar voice commands. Export PDF = print styles in `globals.css`.

## Question panel (editor)

- `problem_statements`: `user_id` set = that user's pasted text; NULL = shared CSES copy, fetched on first open. Rendered with react-markdown + KaTeX (`components/editor/question.tsx`).
- Sample tests run one by one through `/code/run`; input goes to stdin (no function-signature harness).

## Revision engine (Module 5)

- `revision_service.py`: Revise 2 weighting (`pick_weight`), 1/3/7/21-day schedule (`schedule`; stage 4 = mastered), queues, fill-in-the-blanks, Bug Hunt, Pattern Flash. No new tables; every attempt is a `revision_logs` row.
- "Due" means `due_clause` / `due_cutoff` in `tracking_service.py` (end of the user's local day, or marked revise later). Use it everywhere.
- Recall modes (revise2, spaced, topic, revise_only, fill_blanks) move the schedule; Bug Hunt and Pattern Flash only log. Remembering before the due date doesn't advance. A problem counts once per day in `revised_count`.
- Bug Hunt's answer key lives server-side in the `ai_requests` row (its id is the challenge id).
- Frontend: `/revise?mode=...` (`components/revision/*`). Queue responses carry no topics, so the pattern isn't spoiled before recall.
- Module 6 hints should increment `user_problems.hints_used`; the weighting already reads it.

## Practice and interview (Module 6)

- `practice_service.py` (contests, hints, interviews, stress tester) and `ai_practice.py` (prompts + offline fallbacks; still go through `ai_service`). AI text is passed through `strip_code`: hints, feedback and the interviewer never hand out code.
- Contest solves come from the Solved button or tracking/sync during the window; an expired contest is closed on the next read.
- Stress runs don't create `code_submissions` (they would pollute "your accepted code"). One test per request.
- Frontend: `/practice?tool=...` (`components/practice/*`); hints live in the editor's Question tab.
- The interviewer is English by default (Hinglish optional; stored on the opening turn). Speech output picks the clearest English browser voice (`lib/voice.ts`).
- Coding screens use `components/ui/split-pane.tsx` (draggable, remembered) and the shared text-size control; the editor page uses the full window width.

## Company prep (Module 7)

- `company_service.py`. Under 20 reported questions = labelled "practice set" (service companies get fundamentals). Never present generated sets as company-reported, and don't seed OA notes with unverified claims.
- `readiness` (60% topic practice, 40% top questions) and `build_days` are pure. Plan ticks are derived from solves/revision logs, not stored.
- Frontend: `/companies`, `?c=slug`, `?view=plan`; today's plan shows on the dashboard.

## Gamification and social (Module 8)

- `game_service.reconcile` derives `xp_events`, badges, level and freezes from history on read; don't award XP inline anywhere. Streak freezes are applied inside `recompute_streak`.
- `social_service.py` is the only place one user sees another: `public_user` fields only, sharing/chat require friendship, boards require membership. This is the deliberate exception to "no cross-user reads".
- Custom problems can't be shared. Duel wins are self-reported (no access to platforms' judges).
- `/api/ws` only sends `{type}` nudges (token as first message); clients also poll. In-process, so single server instance.
- Feedback is stored in the `feedback` table (no admin screen yet).

## Analytics and extras (Module 9)

- `analytics_service.py` computes everything on read. Charts are hand-rolled single-series SVG/CSS (`components/analytics/charts.tsx`).
- `contest_service.py`: calendar from Codeforces API, LeetCode GraphQL and CodeChef (refreshed hourly on read + every 6 h); email reminders every 5 min; upsolve list (auto for Codeforces via the linked handle).
- Codeforces `contest.standings` rejects extra parameters: use `fetch_codeforces_contest_problems` (problemset API).
- SQL problems are LeetCode `database`-tagged rows with `domain='sql'` (`python -m app.seed sql`, run after `leetcode`).
- GATE: never write or copy exam questions. Users log questions (private custom problems, `domain='gate'`) against official papers; only link paper URLs you've verified.

## Experience layer (landing + polish)

- All UI text and AI output is plain English (the original Hinglish requirement was dropped by the user). The note parser still *recognises* Hinglish keywords in input.
- `lib/guide.ts` feeds the first-run tour and per-page guide (`components/onboarding/tour.tsx`); bump `TOUR_VERSION` to show it again. Nav targets use `data-tour`.
- Sound/voice respect settings; `lib/voice.ts` holds the chosen voice. Focus music is synthesised in `lib/ambience.ts` (no files) and only starts from a click or the user's focus-mode setting.
- Focus Rooms (`room_service.py`) are in memory on purpose: friends-only by invite, chat never stored, single server process.
- Room live code (`components/rooms/workspace.tsx`): opt-in per member, readable only by members while sharing is on, wiped when it stops. A request to see never reveals anything by itself. Code only, not screen capture.
- Presence: `social_service.presence` honours `invisible` / `show_activity`; clients may only send fixed activity keys.
- Accents (`html[data-accent]`) unlock by level; `lib/personalise.ts` has ranks and daily quests (computed from real activity, no extra XP).

## Layout rules

- Pages use the full window width. Don't wrap screens in `max-w-3xl`; on wide screens use columns (filters/facts beside lists, input beside results). Focus screens (revision cards) may stay narrower.
- Verify new screens at 1920, 1366 and 390 px.

## Commands

```bash
docker compose up -d                       # local Postgres (localhost:5432, grindset/grindset)
cd backend
.venv/Scripts/alembic upgrade head         # migrate
.venv/Scripts/uvicorn app.main:app --port 8000      # restart after backend changes (see note below)
.venv/Scripts/python -m app.seed           # import/refresh the question bank
.venv/Scripts/python -m pytest -q          # tests (SQLite in-memory)
.venv/Scripts/alembic revision --autogenerate -m "msg"

cd frontend
npm run dev                                # http://localhost:3000
npx tsc --noEmit && npx eslint src         # must be clean before committing
```

Without SMTP or Resend settings in `backend/.env`, OTP emails print to the uvicorn console.

`uvicorn --reload` (WatchFiles) hangs on reload on this machine: run without `--reload` and restart the API after backend changes.

If a CSS/JS change doesn't show up in `npm run dev` (file watching in OneDrive folders is flaky), stop the dev server, delete `frontend/.next`, and start it again.

On this machine npm can time out on IPv6; if installs hang, run with `NODE_OPTIONS=--dns-result-order=ipv4first`.

## Rules (spec §8, summarised)

- Every API route uses `CurrentUser` (`app/api/deps.py`) and filters by `user.id`. No cross-user reads.
- All AI calls go through `app/services/ai_service.py`; all LeetCode/Codeforces/Judge0 calls go through backend services, never from the browser.
- Never scrape problem statements. Only user-pasted text (private) and openly licensed, credited sources (CSES, CC BY-NC-SA 4.0) may be stored: see `statement_service.py`.
- Pydantic schemas for every request and response.
- Tests for core logic: auth, revision scheduling, Revise 2 weighting, XP.
- UI: glass on at most 2-3 layers, respect Motion setting and reduced motion (`useMotionEnabled`), loading rules via `useLoadingPhase` (nothing <300 ms, skeleton up to 2 s, tips or progress beyond).
- Free tiers only. Mobile responsive. Clear commit messages.
