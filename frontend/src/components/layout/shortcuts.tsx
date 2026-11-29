"use client";

/** Keyboard navigation (press g then a letter, ? for help) and the "recently opened" trail. */
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Dialog } from "@/components/ui/dialog";

export const SHORTCUTS: [string, string, string][] = [
  ["d", "Dashboard", "/dashboard"],
  ["t", "Topics", "/topics"],
  ["p", "Problems", "/problems"],
  ["r", "Revise", "/revise"],
  ["e", "Editor", "/editor"],
  ["n", "Notes", "/notes"],
  ["i", "Practice", "/practice"],
  ["c", "Companies", "/companies"],
  ["o", "Focus rooms", "/rooms"],
  ["l", "Leagues", "/leagues"],
  ["a", "Analytics", "/analytics"],
  ["k", "Contests", "/contests"],
  ["s", "Settings", "/settings"],
];

const OPEN_HELP = "grindset:shortcuts";
export const openShortcuts = () => window.dispatchEvent(new Event(OPEN_HELP));

export function Shortcuts() {
  const router = useRouter();
  const [help, setHelp] = useState(false);
  const leader = useRef(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable=true], .monaco-editor, [cmdk-root], [role=dialog]")) return;
      if (e.key === "?") {
        e.preventDefault();
        setHelp(true);
      } else if (e.key === "g") leader.current = Date.now();
      else if (Date.now() - leader.current < 1200) {
        const hit = SHORTCUTS.find(([key]) => key === e.key);
        if (hit) {
          e.preventDefault();
          leader.current = 0;
          router.push(hit[2]);
        }
      }
    };
    const open = () => setHelp(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_HELP, open);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_HELP, open);
    };
  }, [router]);

  return (
    <Dialog open={help} onClose={() => setHelp(false)} title="Keyboard shortcuts" description="Press g, then a letter, from anywhere.">
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {SHORTCUTS.map(([key, label]) => (
          <li key={key} className="flex items-center justify-between rounded-xl bg-foreground/[0.04] px-3 py-1.5 text-sm">
            {label}
            <span className="font-mono text-xs">
              <kbd className="rounded border px-1.5">g</kbd> <kbd className="rounded border px-1.5">{key}</kbd>
            </span>
          </li>
        ))}
        <li className="flex items-center justify-between rounded-xl bg-foreground/[0.04] px-3 py-1.5 text-sm">
          Command palette <kbd className="rounded border px-1.5 font-mono text-xs">Ctrl K</kbd>
        </li>
        <li className="flex items-center justify-between rounded-xl bg-foreground/[0.04] px-3 py-1.5 text-sm">
          This help <kbd className="rounded border px-1.5 font-mono text-xs">?</kbd>
        </li>
      </ul>
    </Dialog>
  );
}

/* ---------------- recently opened problems ("continue where you left off") ---------------- */
const RECENT = "grindset:recent";
const CHANGED = "grindset:recent-changed";
export type Recent = { id: string; title: string; at: number };
const EMPTY: Recent[] = [];
let cache: { raw: string | null; list: Recent[] } = { raw: null, list: EMPTY };

function read(): Recent[] {
  const raw = localStorage.getItem(RECENT);
  if (raw !== cache.raw) {
    try {
      cache = { raw, list: raw ? (JSON.parse(raw) as Recent[]) : EMPTY };
    } catch {
      cache = { raw, list: EMPTY };
    }
  }
  return cache.list;
}

export function remember(userId: string, problem: { id: string; title: string }) {
  localStorage.setItem("grindset:recent-owner", userId);
  const list = [{ id: problem.id, title: problem.title, at: Date.now() }, ...read().filter((r) => r.id !== problem.id)].slice(0, 6);
  localStorage.setItem(RECENT, JSON.stringify(list));
  window.dispatchEvent(new Event(CHANGED));
}

/** Only for the person who opened them (a shared computer shouldn't show someone else's trail). */
export function useRecent(userId: string | undefined) {
  const list = useSyncExternalStore(
    (cb) => {
      window.addEventListener(CHANGED, cb);
      return () => window.removeEventListener(CHANGED, cb);
    },
    read,
    () => EMPTY,
  );
  return typeof window !== "undefined" && localStorage.getItem("grindset:recent-owner") === userId ? list : EMPTY;
}

/** Remembers the problem open in the editor or drawer. */
export function useRemember(userId: string | undefined, problem: { id: string; title: string } | null | undefined) {
  const pathname = usePathname();
  const id = problem?.id;
  const title = problem?.title;
  useEffect(() => {
    if (userId && id && title) remember(userId, { id, title });
  }, [userId, id, title, pathname]);
}
