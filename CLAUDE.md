# Grindset

Full-stack DSA practice + revision platform. **`SPEC.md` is the source of truth**: read it before working on a module.

## Build progress (spec §7 order, one module at a time; commit after each)

- [x] Module 0: Foundation (schema for all modules, auth, base layout, theme)
- [ ] Module 1: Question bank
- [ ] Module 2: Tracking
- [ ] Module 3: Code editor
- [ ] Module 4: AI notes
- [ ] Module 5: Revision engine
- [ ] Module 6: Practice and interview
- [ ] Module 7: Company prep
- [ ] Module 8: Gamification and social
- [ ] Module 9: Analytics and extras
- [ ] Module 10: Browser extension
- [ ] Landing page + polish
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
  - `(app)` routes are client-rendered behind `AppShell`; pages must render `null` until `useAuth().user` exists.

## Commands

```bash
docker compose up -d                       # local Postgres (localhost:5432, grindset/grindset)
cd backend
.venv/Scripts/alembic upgrade head         # migrate
.venv/Scripts/uvicorn app.main:app --reload --port 8000
.venv/Scripts/python -m pytest -q          # tests (SQLite in-memory)
.venv/Scripts/alembic revision --autogenerate -m "msg"

cd frontend
npm run dev                                # http://localhost:3000
npx tsc --noEmit && npx eslint src         # must be clean before committing
```

Without `RESEND_API_KEY`, OTP emails print to the uvicorn console.

On this machine npm can time out on IPv6; if installs hang, run with `NODE_OPTIONS=--dns-result-order=ipv4first`.

## Rules (spec §8, summarised)

- Every API route uses `CurrentUser` (`app/api/deps.py`) and filters by `user.id`. No cross-user reads.
- All AI calls go through `app/services/ai_service.py`; all LeetCode/Codeforces/Judge0 calls go through backend services, never from the browser.
- Store problem metadata and links only, never problem statements.
- Pydantic schemas for every request and response.
- Tests for core logic: auth, revision scheduling, Revise 2 weighting, XP.
- UI: glass on at most 2-3 layers, respect Motion setting and reduced motion (`useMotionEnabled`), loading rules via `useLoadingPhase` (nothing <300 ms, skeleton up to 2 s, tips or progress beyond).
- Free tiers only. Mobile responsive. Clear commit messages.
