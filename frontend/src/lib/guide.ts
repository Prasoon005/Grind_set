/** What each part of the app is for. Used by the first-run tour and the per-page guide. */

export const TOUR_VERSION = 1;

export type GuideStep = { id: string; href: string; target?: string; title: string; text: string };

export const GUIDE: GuideStep[] = [
  { id: "dashboard", href: "/dashboard", target: '[data-tour="/dashboard"]', title: "Your dashboard", text: "This is home. Daily quests, your streak, an activity heatmap and the problems due for revision are all here." },
  { id: "topics", href: "/topics", target: '[data-tour="/topics"]', title: "Topics", text: "Pick a topic such as sliding window or graphs. Each one is a ladder that climbs from easy to hard, with questions from many platforms." },
  { id: "problems", href: "/problems", target: '[data-tour="/problems"]', title: "All problems", text: "Search and filter the whole question bank. Open any problem to set its status, start a timer, add notes or share it." },
  { id: "revise", href: "/revise", target: '[data-tour="/revise"]', title: "Revise", text: "Solved once is not learnt. Revise brings old problems back after one, three, seven and twenty one days, with games like bug hunt and pattern flash." },
  { id: "editor", href: "/editor", target: '[data-tour="/editor"]', title: "Code editor", text: "Write and run C plus plus, Java or Python. Drag the divider to resize, use the plus and minus buttons for text size, and go full screen to focus." },
  { id: "notes", href: "/notes", target: '[data-tour="/notes"]', title: "Notes", text: "Type or speak a rough note and get a clean, structured one: the clue, the approach and the mistakes to avoid." },
  { id: "practice", href: "/practice", target: '[data-tour="/practice"]', title: "Practice", text: "Run a timed mock contest, face the AI interviewer, check your approach, predict time limits, or stress test your code." },
  { id: "companies", href: "/companies", target: '[data-tour="/companies"]', title: "Companies", text: "See how ready you are for a company, and build a day by day countdown plan before an interview." },
  { id: "rooms", href: "/rooms", target: '[data-tour="/rooms"]', title: "Focus Rooms", text: "Invite friends and solve together, with calm music, a timer and chat. Share your code live when someone is stuck, or seal approaches and reveal them all at once." },
  { id: "leagues", href: "/leagues", target: '[data-tour="/leagues"]', title: "Leagues and rewards", text: "Earn experience points, level up, beat topic bosses, add friends, chat, and race them in one on one duels." },
  { id: "analytics", href: "/analytics", target: '[data-tour="/analytics"]', title: "Analytics", text: "Find your strong and weak topics, and get clear suggestions for what to practise this week." },
  { id: "contests", href: "/contests", target: '[data-tour="/contests"]', title: "Contests", text: "A calendar of upcoming contests with email reminders, and a list of problems to finish afterwards." },
  { id: "library", href: "/library", target: '[data-tour="/library"]', title: "SQL and GATE", text: "Practise SQL questions and keep track of GATE previous year questions." },
  { id: "search", href: "/dashboard", target: '[data-tour="search"]', title: "Command palette", text: "Press Control K anywhere to jump to a page, start revision or add a question. The microphone next to it takes voice commands such as open graphs." },
  { id: "bell", href: "/dashboard", target: '[data-tour="notifications"]', title: "Notifications and music", text: "The bell shows everything waiting for you. The headphones next to it play focus music, and the question mark explains whichever page you are on." },
  { id: "settings", href: "/settings", target: '[data-tour="/settings"]', title: "Make it yours", text: "Choose your accent colour, voice, sounds, motion and what appears on your dashboard. You can replay this tour from here at any time." },
];

/** Guide entry for the page you're on. */
export const guideFor = (pathname: string) => GUIDE.find((g) => g.id !== "search" && g.id !== "bell" && (pathname === g.href || pathname.startsWith(`${g.href}/`))) ?? null;
