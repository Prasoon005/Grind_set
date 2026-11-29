"use client";

/** The bell: everything waiting for you, with an optional desktop alert when the tab is in the background. */
import { Bell, BookOpen, CalendarClock, MessageCircle, Share2, Swords, UserPlus, Users } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { ping } from "@/lib/feedback";
import type { Notice } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

const ICONS: Record<Notice["kind"], React.ElementType> = { friend: UserPlus, message: MessageCircle, share: Share2, duel: Swords, room: Users, revision: BookOpen, contest: CalendarClock };
const SEEN = "grindset:seen-notices";

const noop = () => () => {};
const permission = () => (typeof Notification === "undefined" ? "unsupported" : Notification.permission);

export function NotificationBell() {
  const { user } = useAuth();
  const { data } = useApi<Notice[]>("/notifications", { refreshInterval: 30_000, revalidateOnFocus: true });
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<string[]>(() => {
    try {
      return JSON.parse((typeof window !== "undefined" && localStorage.getItem(SEEN)) || "[]");
    } catch {
      return [];
    }
  });
  const stored = useSyncExternalStore(noop, permission, () => "default" as const);
  const [granted, setGranted] = useState<string | null>(null);
  const desktop = granted ?? stored;
  const announced = useRef<Set<string> | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const settings = user?.settings;
  const unread = (data ?? []).filter((n) => !seen.includes(n.id)).length;

  // Sound + desktop alert for things that arrive while you're here (not for what was already waiting).
  useEffect(() => {
    if (!data) return;
    if (announced.current === null) {
      announced.current = new Set(data.map((n) => n.id));
      return;
    }
    const fresh = data.filter((n) => !announced.current!.has(n.id) && n.kind !== "revision");
    data.forEach((n) => announced.current!.add(n.id));
    if (!fresh.length) return;
    ping(settings);
    if (document.hidden && permission() === "granted") new Notification(fresh[0].title, { body: fresh[0].detail, tag: fresh[0].id });
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps -- react to new data only

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function toggle() {
    if (!open && data) {
      const ids = data.map((n) => n.id);
      setSeen(ids);
      localStorage.setItem(SEEN, JSON.stringify(ids));
    }
    setOpen((o) => !o);
  }

  return (
    <div ref={ref} className="relative shrink-0" data-tour="notifications">
      <Button variant="ghost" size="icon" onClick={toggle} aria-label={unread ? `Notifications, ${unread} new` : "Notifications"} aria-expanded={open} title="Notifications">
        <motion.span animate={unread ? { rotate: [0, -14, 12, -8, 0] } : {}} transition={{ duration: 0.7, repeat: unread ? Infinity : 0, repeatDelay: 4 }}>
          <Bell />
        </motion.span>
        {unread > 0 && <span className="absolute right-0.5 top-0.5 rounded-full bg-destructive px-1 font-mono text-[9px] leading-4 text-white">{unread}</span>}
      </Button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="glass-strong fixed right-3 top-14 z-50 w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl p-2 sm:absolute sm:right-0 sm:top-11">
            <p className="px-3 py-2 text-sm font-semibold">Notifications</p>
            <ul className="max-h-[60vh] overflow-y-auto">
              {data?.length === 0 && <li className="px-3 py-6 text-center font-mono text-xs text-muted-foreground">{"> all caught up."}</li>}
              {data?.map((n) => {
                const Icon = ICONS[n.kind];
                return (
                  <li key={n.id}>
                    <Link href={n.href} onClick={() => setOpen(false)} className="flex gap-3 rounded-xl px-3 py-2.5 hover:bg-foreground/[0.06]">
                      <Icon className={cn("mt-0.5 size-4 shrink-0", n.kind === "duel" ? "text-number" : n.kind === "revision" ? "text-string" : "text-primary")} />
                      <span className="min-w-0">
                        <span className="block text-sm">{n.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">{n.detail}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            {desktop === "default" && (
              <button onClick={() => void Notification.requestPermission().then(setGranted)} className="w-full rounded-xl border-t px-3 py-2 text-left text-xs text-primary hover:underline">
                Also alert me on the desktop when this tab is hidden
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
