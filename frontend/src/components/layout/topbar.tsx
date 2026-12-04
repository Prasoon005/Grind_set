"use client";

import { EyeOff, LogOut, Menu, Search, Settings, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FeedbackButton } from "@/components/social/dialogs";
import { XpChip } from "@/components/social/watcher";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { useIsMac } from "@/lib/hooks";
import { initials } from "@/lib/utils";
import { useCommandPalette } from "./command-palette";
import { MusicButton } from "./music";
import { NotificationBell } from "./notifications";
import { FullscreenButton, GuideButton } from "./top-actions";
import { SidebarContent } from "./sidebar";
import { ThemeToggle } from "./theme-toggle";
import { VoiceCommand } from "./voice-command";

function UserMenu() {
  const { user, logout, updateSettings } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!user) return null;
  const name = user.display_name || user.username;

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="grid size-9 place-items-center rounded-full bg-line-violet text-sm font-bold text-white ring-2 ring-background transition-transform hover:scale-105"
        aria-label="Account menu"
        aria-expanded={open}
      >
        {initials(name)}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.16 }}
            className="glass-strong absolute right-0 top-11 z-40 w-60 origin-top-right rounded-2xl p-1.5"
            role="menu"
          >
            <div className="px-3 py-2">
              <p className="truncate text-sm font-medium">{name}</p>
              <p className="truncate figures text-xs text-muted-foreground">@{user.username}</p>
            </div>
            <div className="my-1 h-px bg-border" />
            <Link
              href="/settings"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-foreground/[0.06]"
              role="menuitem"
            >
              <Settings className="size-4" /> Settings
            </Link>
            <button
              onClick={() => void updateSettings({ invisible: !user.settings.invisible }).catch(() => {})}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-foreground/[0.06]"
              role="menuitemcheckbox"
              aria-checked={!!user.settings.invisible}
            >
              <EyeOff className="size-4" /> Invisible mode
              <span className={`ml-auto figures text-xs ${user.settings.invisible ? "text-string" : "text-muted-foreground"}`}>{user.settings.invisible ? "on" : "off"}</span>
            </button>
            <button
              onClick={async () => {
                await logout();
                router.replace("/login");
              }}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-destructive hover:bg-destructive/10"
              role="menuitem"
            >
              <LogOut className="size-4" /> Log out
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Topbar({ title }: { title?: string }) {
  const { open } = useCommandPalette();
  const mac = useIsMac();
  const [drawer, setDrawer] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-20 flex h-16 items-center gap-1.5 border-b bg-background px-3 sm:gap-3 md:px-6">
        <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setDrawer(true)} aria-label="Open menu">
          <Menu />
        </Button>
        {title && <h1 className="hidden text-lg font-semibold tracking-tight sm:block">{title}</h1>}

        <button
          onClick={open}
          data-tour="search"
          className="ml-auto flex h-9 w-full min-w-0 max-w-xs items-center gap-2 rounded-lg border border-input bg-panel px-3 text-sm text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground sm:w-80"
        >
          <Search className="size-4" />
          <span className="flex-1 truncate text-left">Search problems or run a command</span>
          <kbd className="hidden rounded-md border px-1.5 py-0.5 text-[10px] sm:inline">{mac ? "⌘" : "Ctrl"} K</kbd>
        </button>
        <XpChip />
        <div className="hidden sm:block">
          <VoiceCommand />
        </div>
        <MusicButton />
        <NotificationBell />
        <div className="hidden items-center md:flex">
          <GuideButton />
          <FullscreenButton />
          <FeedbackButton />
        </div>
        <ThemeToggle />
        <UserMenu />
      </header>

      <AnimatePresence>
        {drawer && (
          <motion.div className="fixed inset-0 z-40 md:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 38 }}
              className="dark absolute inset-y-0 left-0 w-72 border-r border-white/[0.06] bg-[#0f1217] text-foreground"
            >
              <Button variant="ghost" size="icon" className="absolute right-2 top-2.5" onClick={() => setDrawer(false)} aria-label="Close menu">
                <X />
              </Button>
              <SidebarContent collapsed={false} onNavigate={() => setDrawer(false)} />
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
