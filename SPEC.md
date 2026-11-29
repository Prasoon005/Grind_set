# Grindset — v1 Master Spec

2026-11-24 · 

## 1. Overview

Grindset (tagline: "Grind smart.") is a full-stack DSA practice and revision platform: pick a topic, practise questions gathered from every major coding platform, track progress, and revise solved problems until the concepts stick. Version 1 ships all ~40 features listed below, built module by module, then deployed.

**Core goals**
- One place for problems from LeetCode, Codeforces, Coding Ninjas (Code360), GFG, CSES, InterviewBit and others.
- Revision first: the app actively brings back solved problems so concepts are not forgotten.
- Personal notes written in Hinglish, converted by AI into structured, friendly notes ("pehle kya socho, kya galti mat karna").
- Interview readiness: company-wise prep, mock interviews, AI interviewer.
- An Apple-like, glassmorphism UI with a coding vibe, voice features and soothing music.

**How to use this spec with Claude Code**
- Save this doc as SPEC.md (or CLAUDE.md) in the project root.
- Ask Claude Code to read it and build **one module at a time**, in the order of Section 7.
- After each module: run it, test it, commit to Git, then move to the next.
- Later versions (v2+) will add LangChain/RAG AI learning sections, deeper SQL, and more.

**Change (2026-11-29, overrides any "Hinglish" mention below):** the whole site, AI output and voices use plain English. Added beyond the original list: guided tour, Focus Rooms (study together with sealed approaches), synthesised focus music, notifications, presence with invisible mode, daily quests, ranks and unlockable accent colours.

## 2. Tech stack and architecture

Next.js frontend talks to a separate FastAPI backend over REST; PostgreSQL stores everything. Python is chosen for the backend so LangChain and AI features in later versions plug in without a rewrite. All services use free tiers.

| Layer | Choice | Notes |
|---|---|---|
| Frontend | Next.js (App Router) + TypeScript | Deployed on Vercel |
| Styling / components | Tailwind CSS + shadcn/ui | Glassmorphism tokens defined once |
| Animation | Framer Motion, GSAP ScrollTrigger, Lenis | Lenis = smooth scroll |
| 3D (optional) | React Three Fiber | Hero only, lazy-loaded |
| Code editor | Monaco Editor | Snippets, hover docs |
| Command palette | cmdk | Ctrl/Cmd + K |
| Audio / voice | Howler.js, Web Speech API | Music, ambience, voice commands, TTS |
| Backend | FastAPI (Python) | REST API, Pydantic schemas |
| ORM / migrations | SQLAlchemy + Alembic |  |
| Database | PostgreSQL (Supabase or Neon) | Free tier |
| Realtime | Supabase Realtime or WebSockets (FastAPI) | Duels, chat |
| Auth | JWT (access + refresh) + email OTP | Optional TOTP authenticator |
| Code execution | Judge0 | Free tier or self-hosted |
| AI | Gemini API (free tier) | Behind one ai_service wrapper |
| Background jobs | APScheduler or FastAPI background tasks | Platform sync, revision scheduling |
| Email | Resend or Brevo (free tier) | OTP, reminders |
| Browser extension | Chrome Manifest V3 | Auto-logs Accepted submissions |
| Backend hosting | Render (free tier sleeps when idle) | Or Railway |

**External data sources**
- **Codeforces:** official public API (problems, tags, ratings, user submissions, contest list).
- **LeetCode:** unofficial GraphQL endpoint, called from the backend only (problem metadata, user solved list). May break if LeetCode changes it.
- **Coding Ninjas, GFG and others:** no API. Use curated seed lists (Striver A2Z, NeetCode 150, Love Babbar 450, saved as links) + add-by-link + the browser extension.
- The question bank stores only title, link, tags, difficulty and platform (platform terms). A statement and sample tests may be stored only when (a) the user pastes them for their own private use, or (b) the source is openly licensed and credited: CSES, CC BY-NC-SA 4.0 (so the app stays non-commercial while it shows them).

**Suggested repo structure**

```
grindset/
  frontend/        Next.js app
  backend/
    app/
      api/         route modules per feature
      models/      SQLAlchemy models
      schemas/     Pydantic schemas
      services/    ai_service, judge_service, sync_service, revision_service
      core/        config, security, db
    alembic/
  extension/       Chrome extension
  SPEC.md          this document
```

## 3. Features (all in v1)

Every feature below ships in v1, grouped into the module that builds it. Module numbers match the build order in Section 7.

### Module 0: Foundation
- Signup / login / logout with JWT; email OTP verification; optional TOTP authenticator app.
- Strict per-user data isolation.
- Dark / light mode (dark first).
- Base layout: glass sidebar, top bar, command palette shell.

### Module 1: Question bank
- **Topic hub:** choose a topic (Arrays, Sliding Window, DP on Trees, Graphs...) and see all questions for it from every platform.
- **Sub-patterns inside topics:** e.g. DP splits into 1D, 2D, Knapsack, LIS, Partition, on Trees.
- **Topic ladder:** questions ordered easy, then classic, then hard.
- **Filters:** difficulty, platform, company, solved/unsolved, needs revision, frequency.
- **Multi-platform bank:** LeetCode, Codeforces, Coding Ninjas, GFG, CSES, InterviewBit and more.
- **Duplicate merging:** the same problem on several platforms appears once, with all links.
- **Add your own question:** paste a link, auto-fill details where possible, else manual entry (with your own answer).
- Company tags on problems.

### Module 2: Tracking
- Status per problem: Solved / Attempted / Stuck / Revise later.
- Time taken per problem (start/stop timer), attempts count, date solved.
- Confidence rating 1 to 5 (khud se kiya / hint li / solution dekha).
- Auto-sync of LeetCode and Codeforces solved lists.
- Streaks, daily goal, heatmap calendar.

### Module 3: Code editor
- **Monaco editor** in the app, C++ / Java / Python.
- **Syntax autocomplete snippets:** pq expands to a min-heap priority_queue, um to unordered_map, bs to a binary search template, and so on.
- **Hover help:** STL / Collections method syntax and complexity (e.g. map.lower_bound() is O(log n)).
- **Run code** with custom input via Judge0.
- **Personal template vault:** save DSU, segment tree, Dijkstra, BFS on grid, trie; insert by shortcut.
- **Focus mode:** full-screen zen editor with Pomodoro timer.
- **Solve replay:** editor snapshots saved while coding, replay how you solved it.

### Module 4: AI notes
- Write a rough note in Hinglish; AI converts it into a structured friendly note with sections: Pehle kya socho (the clue), Pattern, Approach (brute, better, optimal), Galti mat karna, Complexity, Similar problems.
- Original Hinglish note kept; toggle between both versions.
- **Voice notes:** speak in Hinglish, converted to an AI note (rubber-duck mode).
- **Pattern cheat sheets:** AI combines all notes of a topic into one revision page.
- **Mistake journal:** all "galti mat karna" points in one place.
- **Mistake auto-classifier:** each failed attempt tagged (off-by-one, overflow, wrong pattern, edge case, TLE) with stats.
- Code snippet per problem with syntax highlighting.
- Export notes as PDF.

### Module 5: Revision engine
- **Revise 2 button:** 2 random problems from your solved list, weighted toward old solves, low confidence, hint used, weak topics.
- **Spaced repetition:** revisit after 1, 3, 7, 21 days; failure resets the interval.
- **Revise-only mode:** problem shown, notes hidden; recall the approach in ~2 minutes, reveal, mark remembered / forgot.
- **Topic revision:** e.g. 5 Sliding Window problems before an interview.
- **Fill-in-the-blanks:** your own accepted code with key lines blanked out.
- **Bug Hunt:** AI plants 1 to 2 bugs in a solved problem's code; you find them.
- **Pattern Flash quiz:** see only the statement, pick the pattern in 30 seconds.

### Module 6: Practice and interview
- **Mock contest mode:** 2 to 3 random unsolved questions (topic or company), 45 / 60 / 90 min timer, report at the end.
- **Levelled AI hints:** hint 1 nudge, hint 2 pattern, hint 3 approach; hint count feeds revision priority.
- **Explain-it checker:** write your approach, AI says if it is correct without giving code.
- **AI interviewer:** asks the question, wants approach before code, follow-ups ("O(1) space?"), voice in and out, final scorecard.
- **TLE predictor:** paste constraints, get target complexity; AI estimates your code's Big-O.
- **Edge-case generator + stress tester:** AI-made tricky inputs; brute vs optimal on random inputs, first mismatch shown.

### Module 7: Company prep
- Company-wise lists (Amazon, Google, Microsoft, Flipkart; TCS, Infosys, Capgemini, Deloitte...).
- **Company readiness %** with weak topics.
- **Countdown plan:** "interview in 10 days" creates a daily plan.
- OA pattern notes per company.

### Module 8: Gamification and social
- XP for solving, revising, streaks; bonus for hard and no-hint solves.
- Levels, topic badges, **boss battle** (one hard problem unlocks a topic badge).
- Streak freeze.
- Friend leagues with weekly leaderboard.
- **Duel mode:** 1v1 live race on the same problem.
- Share problems with other users; chat; site feedback form.

### Module 9: Analytics and extras
- Topic strength radar chart, difficulty and platform split, solved per week.
- Average time per topic.
- Weak-topic suggestions ("Is week Graphs pe 5 problems karo").
- **Contest calendar:** Codeforces (API), LeetCode weekly/biweekly, CodeChef; reminders; post-contest upsolve list.
- Video links per problem/topic with timestamps and notes.
- SQL practice section.
- GATE section: DS and Algo previous-year questions.

### Module 10: Browser extension
- Chrome extension detects Accepted on LeetCode, Codeforces, GFG, Coding Ninjas; logs problem, time and code to the app automatically.

## 4. UI/UX design spec

The look is "Apple x Glass x Code": Apple-clean layout and typography, frosted-glass surfaces over a moving aurora background, and code-inspired details throughout. Every screen should feel professional, dynamic and calm.

### Design language
- **Layout:** generous whitespace, big bold headlines, short punchy copy ("Revise smarter. Not harder.").
- **Fonts:** Geist or Inter for text; JetBrains Mono or Geist Mono for numbers, stats and code.
- **Shape:** corner radius 16 to 24 px, soft shadows, smooth easing on every transition.
- **Glass recipe:** semi-transparent fill + backdrop-blur + 1 px white border at ~10% opacity + faint top highlight.
- **Background:** slow-moving aurora gradient (deep navy, purple, teal) on dark; glass needs colour behind it.
- **Themes:** dark first; light mode as soft frosted white.
- **Accent colours:** taken from syntax highlighting (keyword purple, string green, function blue).

### Coding-vibe elements
- Hero headline types itself with a blinking cursor: > solve. revise. repeat.
- Command palette (Ctrl/Cmd + K) styled like a terminal: > revise 2, > open dp, > start focus.
- Stats printed like terminal output: streak: 14 days.

### Mouse and motion
- **Custom cursor:** small dot with a trailing glowing ring; grows over clickable elements.
- **Spotlight cards:** radial light follows the mouse across glass cards.
- **3D tilt:** cards tilt slightly toward the cursor.
- **Magnetic buttons:** primary CTAs pull toward the cursor.
- **Parallax:** background layers move at different speeds on scroll and mouse move.
- **Apple-style scroll storytelling:** pinned landing sections that animate as you scroll (GSAP ScrollTrigger).
- **Smooth scrolling** site-wide (Lenis).
- **Page transitions:** fade + slide.
- **Micro-interactions:** confetti + soft chime on Accepted, rolling XP counter, glowing badge pop, red shake on Wrong Answer.

### Landing page sections
- **Hero:** typing headline, floating glass code-editor mockup, aurora background, magnetic "Start practising" button.
- **The problem:** "Solved 300 problems, yaad 30 bhi nahi?" with problems fading away on scroll.
- **Bento feature grid:** glass tiles of mixed sizes, each with a small hover animation.
- **Interactive AI notes demo:** Hinglish note on the left transforms live into the structured note on the right.
- **Revise 2 demo:** card-shuffle animation dealing 2 problems.
- **Editor demo:** typing pq expands the autocomplete.
- **Gamification:** XP bar fills, badges unlock, duel animation.
- **Platforms strip:** supported platform names (text, not logos) in a subtle marquee.
- **Final CTA + footer.**

No fake testimonials or user counts; add real ones later.

### App UI (after login)
- Collapsible glass sidebar (icons when collapsed).
- Dashboard of widget cards: today's revision, streak, heatmap, weak topics, upcoming contests.
- Topic pages with a glowing progress ring per topic.
- Zen editor: full screen, music player docked at the bottom.
- Command palette available everywhere.

### Professional guardrails
- Respect prefers-reduced-motion and add a Motion on/off setting.
- Glass on at most 2 to 3 layers per screen (blur is GPU-heavy).
- Keep text contrast readable on glass; add a slight tint behind text when needed.
- Lazy-load 3D, music and heavy animation; keep first load fast.

## 5. Voice, sound and music

Voice and audio make the app feel calm and hands-free; every sound can be muted and nothing plays without the user's choice.

### Voice
- **Voice commands** (Web Speech API): "Revise two", "Start timer", "Open graphs".
- **Hinglish voice notes** converted into AI notes.
- **AI interviewer** speaks questions and follow-ups (browser speech synthesis); user answers by voice.

### Sound design
- Soft click on key actions, chime on Accepted, gentle tone when a timer ends.
- Global mute toggle and volume setting.

### Music and ambience
- **Focus music player:** lofi, ambient, piano, synthwave playlists.
- **Ambient mixer:** rain, cafe, keyboard typing, fireplace, each with its own volume slider.
- Music starts when focus mode starts (if enabled), with smooth fade in and out.
- Optional mood change by time of day.
- Small visualiser pulsing with the beat.
- **Source:** royalty-free / CC0 tracks (Pixabay Music, Free Music Archive), self-hosted. No YouTube or Spotify embeds.
- Audio loaded only when the player is opened (Howler.js).

## 6. Loading states

No plain spinners: every wait shows something useful or beautiful, chosen by how long it lasts.

| Wait | What to show |
|---|---|
| Under 300 ms | Nothing (avoids flicker) |
| 300 ms to 2 s | Skeleton shimmer or a small loader |
| Over 2 s | Tips, algorithm animations, or real progress steps |

**Loader designs**
- **Terminal boot loader** (first app load): lines type out with green ticks, e.g. > initializing workspace... ok, > fetching your problems... ok, > loading revision queue... ok, > ready. let's grind.
- **DSA tip card:** rotating tips on glass, e.g. "Sorted array + pair dhundhna hai? Two pointers socho."
- **Own-note flashback:** a random line from the user's mistake journal.
- **Algorithm animations:** sorting bars, BFS wave on a grid, binary search narrowing, tree building, stack push/pop; a different one each time.
- **Skeleton shimmer:** glass placeholders shaped like the real content, so nothing jumps when data arrives.
- **AI thinking:** pulsing dots in a glass bubble, then the response streams in word by word.
- **Code compile loader** (Run): compiling... progress line with blinking cursor; result card flips in (green glow Accepted, red shake Wrong Answer).
- **Breathing loader** (long syncs): a glowing circle expanding and contracting at breathing pace, "Breathe in... syncing your progress".
- **Real progress:** long tasks show real counts, e.g. "Imported 142 / 300 problems" with a smooth bar.

All loaders fade in and out; with reduced motion on, they become simple fades.

## 7. Build order and deployment

Build the modules in this order: each depends on the ones before it, so following it avoids rewriting code. Finish, test and commit each module before starting the next.
- **Module 0, Foundation:** repo setup, full database schema for all modules (designed upfront), auth, base layout, theme.
- **Module 1, Question bank:** seed lists, Codeforces + LeetCode fetchers, duplicate merging, topics, filters.
- **Module 2, Tracking:** status, timer, confidence, streaks, heatmap, auto-sync.
- **Module 3, Code editor:** Monaco, snippets, hover help, Judge0, template vault, focus mode, solve replay.
- **Module 4, AI notes:** ai_service wrapper, Hinglish conversion, voice notes, cheat sheets, mistake journal, PDF export.
- **Module 5, Revision engine:** Revise 2 weighting, spaced repetition, revise-only, fill-in-the-blanks, Bug Hunt, Pattern Flash.
- **Module 6, Practice and interview:** mock contests, hints, explain checker, AI interviewer, TLE predictor, stress tester.
- **Module 7, Company prep:** lists, readiness %, countdown plan, OA notes.
- **Module 8, Gamification and social:** XP, badges, boss battles, leagues, duels, sharing, chat, feedback.
- **Module 9, Analytics and extras:** charts, suggestions, contest calendar, videos, SQL, GATE.
- **Module 10, Extension:** Chrome extension auto-logging.
- **Landing page + polish:** full landing page, loaders, music, voice, motion pass, accessibility pass.
- **Deploy:** frontend on Vercel, backend on Render, database on Supabase or Neon; environment variables set; custom domain optional.

**Deployment checklist**
- All secrets in environment variables (no keys in Git)
- CORS limited to the frontend domain
- Database migrations run on the production database
- Rate limits on AI, Judge0 and auth endpoints
- Seed data loaded (topics, problems, companies)
- Extension pointed at the production API
- README with screenshots and a live link (for resume and GitHub)

## 8. Rules for Claude Code

These rules apply to every module; give them to Claude Code along with this spec.
- Build one module at a time, in Section 7 order; do not start the next until the current one runs and is committed.
- Free tools and free tiers only.
- Every API route is authenticated and scoped to the current user (no cross-user data leaks).
- All AI calls go through services/ai_service.py so the provider (Gemini now, LangChain later) can be swapped in one place.
- All external platform calls (LeetCode, Codeforces, Judge0) go through backend services, never directly from the browser.
- Never scrape or copy problem statements from platforms. The only exceptions: text the user pastes (private to them) and openly licensed sources shown with credit (CSES).
- Use Pydantic schemas for every request and response; validate all input.
- Write tests for core logic: revision scheduling, Revise 2 weighting, XP calculation, auth.
- Follow the UI spec (Section 4) for every screen: glass components, motion, reduced-motion support.
- Use the loading rules (Section 6) for every async action.
- Keep components reusable (GlassCard, MagneticButton, SpotlightCard, Loader variants) in a shared components/ui folder.
- Mobile responsive on every page.
- Commit with clear messages after each feature.

**Planned for later versions (not v1):** AI learning sections (LLM, RAG, LangChain), advanced SQL track, and more.
