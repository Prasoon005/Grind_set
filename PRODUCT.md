# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- College students in India preparing for campus placements and internships (LeetCode, GeeksforGeeks, company online assessments).
- Working developers preparing to switch jobs into product companies.
- Competitive programmers climbing Codeforces / CodeChef ratings.
- GATE CS aspirants practising alongside DSA.

Sessions happen both ways, equally: long evening or night practice at a laptop (hostel room, desk), and short 15-30 minute revision bursts, sometimes on a phone.

## Product Purpose

Grindset is one home for DSA preparation: practise problems from every major platform, track what you solve, and revise it until it sticks. Success is a user who still remembers the pattern weeks after solving a problem, and who opens the app each day knowing exactly what to do next.

## Positioning

Revision first. Most platforms count solves; Grindset brings solved problems back on a 1/3/7/21-day schedule weighted toward the shaky ones ("Revise 2"), so a solve stays solved. It aggregates problems across LeetCode, Codeforces, CSES, GFG and more instead of locking the user into one judge.

## Operating Context

- Daily loop: dashboard (today's goal, due revisions, streak) → problems / topic ladders → editor (Monaco, Judge0 runs) → notes → revision queue.
- Practice tools: contests, AI hints, AI interviewer, stress tester; company prep plans with readiness scores; contest calendar.
- Social: friends, duels, focus rooms with music and sealed approaches, leagues; XP, ranks, quests and unlockable accents.
- Auth: email OTP signup, login, optional TOTP.

## Capabilities and Constraints

- Next.js 16 + Tailwind v4 + motion frontend; FastAPI backend. Free tiers only.
- Must respect the Motion setting and reduced motion; loading rules: nothing under 300 ms, skeleton up to 2 s, tips or progress beyond.
- Mobile responsive; pages use the full window width; screens verified at 1920, 1366 and 390 px.
- Never copy problem statements; platform names belong to their owners.
- Plain English UI text.

## Brand Commitments

- Name: Grindset, tagline "Grind smart." Wordmark currently `>_ grindset` in mono.
- The landing page keeps the swinging pendulum hero (drag-and-fling charm that wipes between question and answer faces); its colours and type follow the app's design system.

## Evidence on Hand

- Real product content: ~12k problems, 18 topics / 26 sub-patterns, curated lists (NeetCode 150, LeetCode 75, Top Interview 150, CSES), 30+ company tags.
- No testimonials, user counts, or press exist. Do not invent them.

## Product Principles

1. Today's next step is always obvious: the app tells you what to solve or revise now.
2. Revision is the hero feature, not an afterthought to solving.
3. Earned, not shouted: progress and rewards reflect real learning and stay out of the way of focus.
4. Built for focus: long sessions at night and quick bursts on a phone are both first-class.
5. It must not look like a generic AI-generated site or SaaS template, nor plain and corporate: it needs a distinct personality.
