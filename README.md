# Grindset

> Grind smart. Practise DSA problems from every major platform, track your progress, and revise until the concepts stick.

**Status:** Module 0 (Foundation) is done. See `CLAUDE.md` for build progress and `SPEC.md` for the full v1 spec.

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
.venv/Scripts/uvicorn app.main:app --reload --port 8000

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

## What Module 0 includes

- Full database schema for all 11 modules (45 tables), with an initial Alembic migration.
- Auth: signup with email OTP verification, login, optional TOTP authenticator, refresh-token rotation with reuse detection, logout and logout-all, password reset, rate limits on auth endpoints.
- Every API route is scoped to the current user.
- UI foundation: aurora background, glass design tokens, dark/light themes, collapsible glass sidebar, top bar, a terminal-style command palette (Ctrl/Cmd + K), terminal boot loader, spotlight/tilt cards, magnetic CTA, and a Motion on/off setting that respects reduced motion.
- Pages: landing (minimal), signup, verify, login (+ TOTP step), forgot password, dashboard (widget shells), settings (profile, theme, motion, sound, daily goal, authenticator, password).
