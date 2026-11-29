"use client";

import { Command } from "cmdk";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useTour } from "@/components/onboarding/tour";
import { useAddProblem } from "@/components/problems/add-problem";
import { useAuth } from "@/lib/auth";
import type { TopicNode } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { isShipped, NAV, NAV_FOOTER } from "./nav";
import { openShortcuts } from "./shortcuts";
import { useToggleTheme } from "./theme-toggle";

const PaletteContext = createContext<{ open: () => void }>({ open: () => {} });
export const useCommandPalette = () => useContext(PaletteContext);

type Cmd = { id: string; label: string; hint?: string; run?: () => void; soon?: number; keywords?: string[] };

export function CommandPaletteProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const router = useRouter();
  const { user, logout, updateSettings } = useAuth();
  const toggleTheme = useToggleTheme();
  const addProblem = useAddProblem();
  const tour = useTour();
  const { data: topics } = useApi<TopicNode[]>(isOpen ? "/topics" : null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const close = useCallback(() => setOpen(false), []);

  const groups = useMemo<{ heading: string; items: Cmd[] }[]>(() => {
    const go = [...NAV, ...NAV_FOOTER].map<Cmd>((n) => ({
      id: `open-${n.href}`,
      label: `open ${n.label.toLowerCase()}`,
      soon: isShipped(n) ? undefined : n.module,
      run: () => router.push(n.href),
    }));
    return [
      {
        heading: "grind",
        items: [
          { id: "revise2", label: "revise 2", hint: "2 random solved problems", run: () => router.push("/revise?mode=revise2") },
          { id: "due", label: "revise due", hint: "spaced repetition", run: () => router.push("/revise?mode=spaced") },
          { id: "flash", label: "pattern flash", hint: "30 seconds per problem", keywords: ["quiz"], run: () => router.push("/revise?mode=pattern_flash") },
          { id: "bugs", label: "bug hunt", hint: "find planted bugs", run: () => router.push("/revise?mode=bug_hunt") },
          { id: "calendar", label: "contest calendar", hint: "upcoming rounds", keywords: ["upsolve"], run: () => router.push("/contests") },
          { id: "sql", label: "sql practice", run: () => router.push("/library?tab=sql") },
          { id: "gate", label: "gate pyq", hint: "previous year questions", run: () => router.push("/library?tab=gate") },
          { id: "room", label: "focus room", hint: "solve with friends", keywords: ["music", "study"], run: () => router.push("/rooms") },
          { id: "tour", label: "take the tour", hint: "how Grindset works", keywords: ["help", "guide"], run: () => tour.start() },
          { id: "keys", label: "keyboard shortcuts", keywords: ["help"], run: () => openShortcuts() },
          { id: "duel", label: "duel a friend", hint: "1v1 race", run: () => router.push("/leagues?tab=duels") },
          { id: "friends", label: "chat with friends", hint: "messages", keywords: ["share"], run: () => router.push("/leagues?tab=friends") },
          { id: "plan", label: "interview countdown", hint: "day-by-day plan", keywords: ["company"], run: () => router.push("/companies?view=plan") },
          { id: "contest", label: "mock contest", hint: "beat the clock", run: () => router.push("/practice?tool=contest") },
          { id: "interview", label: "interview me", hint: "AI interviewer", run: () => router.push("/practice?tool=interview") },
          { id: "tle", label: "tle check", hint: "constraints → complexity", keywords: ["complexity"], run: () => router.push("/practice?tool=tle") },
          { id: "stress", label: "stress test", hint: "brute vs yours", keywords: ["edge"], run: () => router.push("/practice?tool=stress") },
          { id: "focus", label: "start focus", hint: "zen editor + pomodoro", run: () => router.push("/editor?focus=1") },
          { id: "note", label: "new note", hint: "rough note → structured note", keywords: ["voice"], run: () => router.push("/notes") },
          { id: "dp", label: "open dp", hint: "dynamic programming", run: () => router.push("/topics/dp") },
          { id: "add", label: "add question", hint: "paste any problem link", keywords: ["new", "link"], run: () => addProblem.open() },
        ],
      },
      {
        heading: "topics",
        items: (topics ?? []).flatMap((t) => [
          { id: `t-${t.slug}`, label: `open ${t.slug}`, hint: t.name, keywords: [t.name], run: () => router.push(`/topics/${t.slug}`) },
          ...t.children.map((c) => ({ id: `t-${c.slug}`, label: `open ${c.slug}`, hint: `${t.name} › ${c.name}`, keywords: [c.name], run: () => router.push(`/topics/${c.slug}`) })),
        ]),
      },
      { heading: "navigate", items: go },
      {
        heading: "system",
        items: [
          { id: "theme", label: "toggle theme", run: toggleTheme, keywords: ["dark", "light"] },
          {
            id: "motion",
            label: user?.settings.motion === false ? "motion on" : "motion off",
            keywords: ["animation", "reduce"],
            run: () => updateSettings({ motion: !(user?.settings.motion ?? true) }).catch(() => toast.error("Couldn't save")),
          },
          {
            id: "logout",
            label: "logout",
            run: async () => {
              await logout();
              router.replace("/login");
            },
          },
        ],
      },
    ];
  }, [router, toggleTheme, user, updateSettings, logout, topics, addProblem, tour]);

  return (
    <PaletteContext.Provider value={{ open: () => setOpen(true) }}>
      {children}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[14vh] backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onMouseDown={(e) => e.target === e.currentTarget && close()}
          >
            <motion.div
              initial={{ opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ type: "spring", stiffness: 500, damping: 36 }}
              className="w-full max-w-xl"
            >
              <Command
                label="Command palette"
                loop
                className="glass-strong overflow-hidden rounded-2xl font-mono text-sm"
                onKeyDown={(e) => e.key === "Escape" && close()}
              >
                <div className="flex items-center gap-2 border-b px-4">
                  <span className="text-string">&gt;</span>
                  <Command.Input
                    autoFocus
                    placeholder="type a command..."
                    className="h-12 flex-1 bg-transparent outline-none placeholder:text-muted-foreground/60"
                  />
                  <kbd className="rounded-md border px-1.5 py-0.5 text-[10px] text-muted-foreground">esc</kbd>
                </div>
                <Command.List className="max-h-[50vh] overflow-y-auto p-2">
                  <Command.Empty className="px-3 py-6 text-center text-muted-foreground">
                    command not found. <span className="text-comment">{"// try \"open\""}</span>
                  </Command.Empty>
                  {groups.map((g) => (
                    <Command.Group
                      key={g.heading}
                      heading={`// ${g.heading}`}
                      className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:text-comment"
                    >
                      {g.items.map((c) => (
                        <Command.Item
                          key={c.id}
                          value={c.label}
                          keywords={c.keywords}
                          disabled={!!c.soon}
                          onSelect={() => {
                            close();
                            c.run?.();
                          }}
                          className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-foreground/90 data-[disabled=true]:cursor-not-allowed data-[disabled=true]:opacity-45 data-[selected=true]:bg-foreground/[0.07] data-[selected=true]:text-foreground"
                        >
                          <span>
                            <span className="text-function">&gt;</span> {c.label}
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            {c.soon ? `module ${c.soon}` : c.hint}
                          </span>
                        </Command.Item>
                      ))}
                    </Command.Group>
                  ))}
                </Command.List>
              </Command>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </PaletteContext.Provider>
  );
}
