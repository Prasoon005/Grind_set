# Grindset

**Grind smart.** One place to practise data structures and algorithms, track what you solve, and keep revising it until you actually remember it.

**Try it live: [grind-set-three.vercel.app](https://grind-set-three.vercel.app)**

> Runs on free hosting. If nobody has visited for a while, the first page load can take about a minute while the server wakes up.

Most practice sites count how many problems you have solved. Grindset cares about whether you still remember them three weeks later. It gathers problems from LeetCode, Codeforces, CSES, GeeksforGeeks and more, tracks your progress across all of them, and brings solved problems back for revision on a 1, 3, 7 and 21 day schedule, leaning towards the ones you found hard.

[![Grindset landing page: "300 solved. 30 recalled?"](docs/screenshots/landing.webp)](https://grind-set-three.vercel.app)

---

## Contents

- [A quick look](#a-quick-look)
- [What you can do with it](#what-you-can-do-with-it)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Run it on your computer](#run-it-on-your-computer)
- [Environment variables](#environment-variables)
- [Project structure](#project-structure)
- [Deploy it for free](#deploy-it-for-free)
- [Tests and checks](#tests-and-checks)
- [Design](#design)
- [Data and licences](#data-and-licences)
- [Roadmap](#roadmap)

---

## A quick look

Screenshots are from a demo account with sample progress.

### Dashboard
Your streak, today's goal, daily quests and how far you have ridden each topic line. Revise 2 is one click away.

![Dashboard](docs/screenshots/dashboard.webp)

<table>
  <tr>
    <td width="50%">
      <h3>Topics</h3>
      Every topic is a metro line with its own colour, split into sub-patterns, plus the curated interview lists.
      <br><br>
      <img src="docs/screenshots/topics.webp" alt="Topics page with line-coloured topic cards">
    </td>
    <td width="50%">
      <h3>Problem bank</h3>
      About 12,000 problems with filters for difficulty, platform, company, list and status. Duplicates across sites are merged.
      <br><br>
      <img src="docs/screenshots/problems.webp" alt="Problem bank with filters and problem list">
    </td>
  </tr>
  <tr>
    <td width="50%">
      <h3>Revision</h3>
      Revise 2, spaced repetition, fill in the blanks, Bug Hunt and Pattern Flash, with what is due today.
      <br><br>
      <img src="docs/screenshots/revise.webp" alt="Revision page with Revise 2 and practice modes">
    </td>
    <td width="50%">
      <h3>Analytics</h3>
      Topic strength, solves per week and a breakdown by difficulty and platform, so weak spots are easy to see.
      <br><br>
      <img src="docs/screenshots/analytics.webp" alt="Analytics page with topic strength radar and weekly solves">
    </td>
  </tr>
  <tr>
    <td width="50%">
      <h3>Company prep</h3>
      A readiness score for 30+ companies and a day-by-day plan up to your interview.
      <br><br>
      <img src="docs/screenshots/companies.webp" alt="Companies page with readiness rings">
    </td>
    <td width="50%">
      <h3>Sign in</h3>
      Sign-up with an email code, and an optional authenticator app.
      <br><br>
      <img src="docs/screenshots/login.webp" alt="Login screen with the metro map welcome panel">
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="68%">
      <h3>The landing page</h3>
      Each section of the page is a stop on a line you ride as you scroll.
      <br><br>
      <img src="docs/screenshots/landing-revision.webp" alt="Landing page section about revision">
    </td>
    <td width="32%">
      <h3>On your phone</h3>
      Every screen works on mobile.
      <br><br>
      <img src="docs/screenshots/mobile-dashboard.webp" alt="Dashboard on a phone">
    </td>
  </tr>
</table>

---

## What you can do with it

### Practise
- **Question bank of about 12,000 problems**: all of LeetCode, Codeforces up to rating 2200, and the CSES problem set. Only titles, links, tags and difficulty are stored; you solve problems on the original platform.
- **18 topics and 26 sub-patterns**, each laid out as a ladder from easy to hard. Dynamic programming, for example, is split into 1D, grid, knapsack, LIS, strings, partition, trees and bitmask.
- **Curated lists**: NeetCode 150, LeetCode 75, Top Interview 150, Top 100 Liked, the free LeetCode problem set and CSES. You can add more lists as JSON files.
- **Filters** by difficulty, platform, company, list and status, plus search by title or problem number.
- **Add any problem by pasting its link** (9 platforms). If the same problem already exists from another site, the link is merged into it instead of creating a duplicate.

### Track
- Mark each problem as solved, attempted, stuck or "revise later", and rate how confident you felt.
- A solve timer that follows you between pages, a daily goal, a streak and a year-long activity heatmap.
- **Connect your LeetCode or Codeforces account** and your solves are ticked off automatically. Codeforces imports your full history; LeetCode syncs recent solves when you return to the tab, on demand, and every 4 hours.

### Code
- A built-in code editor (C++, Java, Python) with snippets, hover help for the standard library, and a template vault (DSU, segment tree, Dijkstra and more).
- Run code against your own input or sample tests through Judge0. Failed runs are sorted into a **mistake journal** automatically.
- Solve replay, focus mode and a Pomodoro timer.

### Notes
- Write or speak a rough note and it is turned into a clean one: the key idea, the approach, the traps to avoid, the complexity and similar problems.
- Topic cheat sheets, a searchable notes library and PDF export.
- AI features use Google Gemini's free tier when a key is set. Without a key, everything still works using a local fallback.

### Revise
- **Revise 2**: one button deals two old problems, weighted towards the ones you were unsure about, needed hints for, or have not seen in a while.
- **Spaced repetition** on a 1 / 3 / 7 / 21 day schedule, until a problem is marked mastered.
- Topic revision, fill-in-the-blanks on your own code, **Bug Hunt** (find the planted bugs) and **Pattern Flash** (name the pattern in 30 seconds).

### Prepare for interviews
- Mock contests, hints that never give away code, an AI interviewer with voice, a "will my approach work?" checker, a time-limit predictor and a stress tester that compares your solution with a brute force.
- **Company prep** for 30+ companies: their most asked questions, a readiness score and a day-by-day plan up to your interview date.

### Study with friends
- Friends, chat, duels and weekly leagues with XP, ranks, daily quests and badges. XP is earned from real learning, not from clicking around.
- **Focus Rooms**: study together with a shared timer, calm synthesised music, optional live code sharing and "sealed approaches", where everyone writes their idea privately and all are revealed at once.

### Extras
- Analytics on your strengths and weak topics, a contest calendar (Codeforces, LeetCode, CodeChef) with email reminders, an upsolve list, SQL practice and a space to log GATE questions against official papers.
- Command palette (Ctrl/Cmd + K), voice commands, light and dark themes, a guided first-run tour, and a Motion setting that turns all animation off.

---

## How it works

```
 Browser (Next.js on :3000)
        |
        |  REST + JSON, access token in memory, refresh token in an httpOnly cookie
        v
 FastAPI backend (:8000) ----> Judge0 (runs code)
        |                 ----> Gemini (AI notes, hints, interviewer)
        |                 ----> LeetCode GraphQL, Codeforces API (problems, syncing)
        |                 ----> SMTP or Resend (sign-up codes, reminders)
        v
 PostgreSQL
```

- The frontend never calls LeetCode, Codeforces, Judge0 or Gemini directly. Every outside call goes through a backend service, so keys stay on the server.
- Every API route checks the signed-in user and only returns that user's data. The social features are the one deliberate exception, and they only expose public profile fields between friends.
- Background jobs (APScheduler) sync platform accounts, refresh the contest calendar and send reminders.

---

## Tech stack

| Part | Tools |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4 |
| Motion and visuals | motion, Paper Shaders (WebGL backgrounds), Lenis smooth scroll |
| Editor and UI | Monaco editor, cmdk command palette, Sonner toasts, SWR |
| Backend | FastAPI, SQLAlchemy 2, Alembic, Pydantic |
| Database | PostgreSQL 16 (SQLite in memory for tests) |
| Auth | JWT access and refresh tokens, email codes, optional authenticator app (TOTP) |
| Services | Judge0 for running code, Google Gemini for AI, SMTP or Resend for email |

Everything runs on free tiers.

---

## Run it on your computer

### What you need
- [Node.js](https://nodejs.org) 22 or newer
- [Python](https://www.python.org) 3.12 or newer
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (for the local database)

### 1. Get the code

```bash
git clone https://github.com/Prasoon005/Grind_set.git
cd Grind_set
```

### 2. Start the database

```bash
docker compose up -d
```

This starts PostgreSQL on `localhost:5432` (user, password and database are all `grindset`).

### 3. Start the backend

```bash
cd backend
python -m venv .venv

# Windows
.venv\Scripts\pip install -r requirements.txt
# macOS / Linux
.venv/bin/pip install -r requirements.txt

cp .env.example .env        # then open .env and set SECRET_KEY (see below)
```

Then, using `.venv\Scripts\` on Windows or `.venv/bin/` on macOS and Linux:

```bash
.venv/Scripts/alembic upgrade head          # create the tables
.venv/Scripts/python -m app.seed            # import the question bank (about 1-2 minutes)
.venv/Scripts/uvicorn app.main:app --port 8000
```

The API is now at http://localhost:8000, with interactive docs at http://localhost:8000/docs.

To re-import only some parts of the question bank, name the steps, for example `python -m app.seed neetcode lists`.

### 4. Start the frontend

In a second terminal:

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000 and sign up.

> **No email set up?** That is fine for local use. The sign-up code is printed in the backend terminal instead of being emailed.

### Common problems

| Problem | Fix |
|---|---|
| A change to CSS or a component does not show up | Stop `npm run dev`, delete `frontend/.next`, start it again. File watching can be unreliable in synced folders such as OneDrive. |
| `npm install` hangs | Run it with `NODE_OPTIONS=--dns-result-order=ipv4first`. |
| The app keeps sending you back to the login page | The backend has stopped. Start `uvicorn` again. |
| `uvicorn --reload` freezes on Windows | Run without `--reload` and restart the backend after changes. |

---

## Environment variables

Copy the example files and fill in what you need. **Never commit `.env` or `.env.local`**: both are in `.gitignore`.

### `backend/.env`

| Variable | Required | What it is |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string. The example points at the Docker database. |
| `SECRET_KEY` | Yes | Signs login tokens. Generate one with `python -c "import secrets; print(secrets.token_urlsafe(48))"`. |
| `FRONTEND_ORIGIN` | No | Where the frontend runs. Defaults to `http://localhost:3000`; set it to your real site address in production. |
| `GEMINI_API_KEY` | No | Free key from [Google AI Studio](https://aistudio.google.com/apikey). Without it, AI features use the offline fallback. |
| `BREVO_API_KEY` | No | Send real emails through [Brevo](https://www.brevo.com)'s HTTP API (300 a day free). Use this on hosts that block SMTP, such as Render's free plan. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | No | Send real emails through Gmail (app password) or Brevo. |
| `RESEND_API_KEY`, `EMAIL_FROM` | No | Send real emails through Resend instead. |
| `JUDGE0_URL` | No | Defaults to the free public Judge0 at https://ce.judge0.com. |
| `COOKIE_SECURE`, `COOKIE_SAMESITE` | Production | Needed when the frontend and API are on different domains. |

### `frontend/.env.local`

| Variable | What it is |
|---|---|
| `NEXT_PUBLIC_API_URL` | Address of the backend API, e.g. `http://localhost:8000/api`. |

---

## Deploy it for free

The live site runs exactly this setup: the website on Vercel, the API on Render and the database on Neon, with the API and database in Singapore.

| Part | Host | Free plan notes |
|---|---|---|
| Database | [Neon](https://neon.tech) | 0.5 GB, plenty for the question bank |
| API | [Render](https://render.com) | Sleeps after 15 minutes idle; the first request after that takes about a minute |
| Frontend | [Vercel](https://vercel.com) | Forwards `/api` to Render, so the login cookie belongs to your own site |

1. **Database.** Create a Neon project and copy its connection string (the direct one, without `-pooler`). From `backend/`, fill it in once:
   ```bash
   DATABASE_URL="postgresql://...neon.tech/neondb?sslmode=require" .venv/Scripts/alembic upgrade head
   DATABASE_URL="postgresql://...neon.tech/neondb?sslmode=require" .venv/Scripts/python -m app.seed
   ```
2. **API.** In Render choose New, then Blueprint, and pick this repository. `render.yaml` sets everything up; it asks for `DATABASE_URL`, `FRONTEND_ORIGIN` (your Vercel address, which you can fill in after step 3), and optionally email and Gemini settings. `SECRET_KEY` is generated for you.
3. **Frontend.** In Vercel import the repository, set the root directory to `frontend`, and add:

   | Variable | Value |
   |---|---|
   | `NEXT_PUBLIC_API_URL` | `/api` |
   | `API_ORIGIN` | `https://<your-render-service>.onrender.com` |
   | `NEXT_PUBLIC_WS_URL` | `wss://<your-render-service>.onrender.com/api/ws` |

4. Put the Vercel address in Render's `FRONTEND_ORIGIN` and redeploy the API.

For sign-up codes to reach people, set `BREVO_API_KEY` in Render (free key from Brevo, under SMTP & API) and set `SMTP_USER` or `EMAIL_FROM` to a sender address you verified in Brevo. Render's free plan blocks SMTP ports, so Gmail SMTP does not work there. Without email settings, codes only appear in Render's logs.

Focus Rooms, live nudges and background jobs live in the API process, so they pause while the free Render service sleeps.

---

## Project structure

```
Grind_set/
├── backend/
│   ├── app/
│   │   ├── api/          Routes (auth, problems, tracking, revision, practice, social, rooms...)
│   │   ├── services/     Business logic (revision schedule, sync, AI, judge, XP, contests...)
│   │   ├── models/       Database tables (SQLAlchemy)
│   │   ├── schemas/      Request and response shapes (Pydantic)
│   │   ├── core/         Settings, database, security, scheduler, rate limits
│   │   ├── seed_data/    Topics, companies and curated lists
│   │   └── seed.py       Question bank importer
│   ├── alembic/          Database migrations
│   └── tests/            113 tests (pytest)
├── frontend/
│   └── src/
│       ├── app/          Pages: landing, sign-in screens, and the app (dashboard, topics,
│       │                 problems, editor, notes, revise, practice, companies, rooms,
│       │                 leagues, analytics, contests, library, settings)
│       ├── components/   UI by feature, plus shared pieces in components/ui
│       └── lib/          API client, auth, data hooks, tracking, voice, sound
├── docker-compose.yml    Local PostgreSQL
├── SPEC.md               Full product specification
└── PRODUCT.md            Who it is for and the design principles
```

---

## Tests and checks

```bash
# Backend: 113 tests, run against an in-memory SQLite database
cd backend
.venv/Scripts/python -m pytest -q

# Frontend: type check and lint (both should be clean before committing)
cd frontend
npx tsc --noEmit
npx eslint src
```

The tests cover the core logic: sign-up and login, the revision schedule, Revise 2 weighting, XP and badges, platform syncing, company plans and Focus Rooms.

---

## Design

The interface is built around one idea: **topics are metro lines and problems are stations**.

- Each topic has its own line colour, taken from a city metro map, and that colour follows it everywhere: topic cards, problem rows, the dashboard and the revision route.
- Your progress through a topic is drawn as a ridden line with a "you are here" station.
- The revision schedule (solved, day 1, day 3, day 7, day 21, mastered) is a short route of its own.
- Behind everything runs a slow-moving colour field and a faint metro network with trains, and the Focus Room timer is a circle line with each member as a station.

All motion respects the Motion setting and the device's reduced-motion preference, and pauses when the tab is hidden. The design rules live in `PRODUCT.md`.

---

## Data and licences

- Problem statements are never scraped. Grindset stores titles, links, tags and difficulty, and you solve problems on the original sites.
- Statements are stored only when you paste them yourself (private to you) or when the source is openly licensed: the CSES problem set, under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), credited in the app. Because of that licence, Grindset stays non-commercial while it shows CSES statements.
- Platform names and logos belong to their owners. Grindset is not affiliated with LeetCode, Codeforces, GeeksforGeeks or any other platform.
- LeetCode data comes from its public but unofficial GraphQL endpoint, which could change without notice.

---

## Roadmap

- [x] Foundation, question bank, tracking, code editor, AI notes
- [x] Revision engine, practice and interview tools, company prep
- [x] Social features, gamification, analytics, Focus Rooms
- [x] Metro Map redesign with living backgrounds
- [ ] Browser extension that logs accepted submissions automatically
- [x] Deployment on Vercel, Render and Neon ([live site](https://grind-set-three.vercel.app))
