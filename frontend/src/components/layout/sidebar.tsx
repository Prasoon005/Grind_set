"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Inbox } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";
import { isShipped, NAV, NAV_FOOTER, type NavItem } from "./nav";

function Item({ item, collapsed, onNavigate }: { item: NavItem; collapsed: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const active = pathname === item.href || pathname.startsWith(item.href + "/");
  const shipped = isShipped(item);
  const Icon = item.icon;
  // Unread messages, requests and duel invites show on the Leagues item.
  const { data: inbox } = useApi<Inbox>(item.href === "/leagues" ? "/social/inbox" : null, { refreshInterval: 30_000 });
  const unread = inbox ? inbox.friend_requests + inbox.messages + inbox.shares + inbox.duels : 0;

  const inner = (
    <>
      {active && (
        <motion.span
          layoutId="nav-active"
          className="absolute inset-0 rounded-xl bg-foreground/[0.07] shadow-[inset_0_1px_0_var(--glass-highlight)]"
          transition={{ type: "spring", stiffness: 420, damping: 34 }}
        />
      )}
      <Icon className={cn("relative size-[18px] shrink-0", active ? "text-primary" : "")} />
      {unread > 0 && (
        <span className={cn("absolute z-10 rounded-full bg-destructive px-1.5 font-mono text-[10px] text-white", collapsed ? "right-0 top-0.5" : "right-2 top-1/2 -translate-y-1/2")} aria-label={`${unread} new`}>
          {unread}
        </span>
      )}
      {!collapsed && (
        <span className="relative flex flex-1 items-center justify-between truncate">
          {item.label}
          {!shipped && (
            <span className="rounded-md bg-foreground/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              soon
            </span>
          )}
        </span>
      )}
    </>
  );

  const cls = cn(
    "relative flex h-9 shrink-0 items-center gap-3 rounded-xl px-3 text-sm transition-colors duration-200",
    collapsed && "justify-center px-0",
    active ? "text-foreground" : "text-muted-foreground",
    shipped ? "hover:text-foreground" : "cursor-not-allowed opacity-50",
  );

  if (!shipped)
    return (
      <span className={cls} title={collapsed ? `${item.label} (Module ${item.module})` : `Arrives in Module ${item.module}`} aria-disabled>
        {inner}
      </span>
    );

  return (
    <Link href={item.href} data-tour={item.href} className={cls} title={collapsed ? item.label : undefined} onClick={onNavigate}>
      {inner}
    </Link>
  );
}

export function SidebarContent({
  collapsed,
  onToggle,
  onNavigate,
}: {
  collapsed: boolean;
  onToggle?: () => void;
  onNavigate?: () => void;
}) {
  return (
    <div className="flex h-full flex-col">
      <div className={cn("flex h-14 items-center gap-2 px-3", collapsed && "justify-center px-0")}>
        <Link href="/dashboard" className="flex items-center gap-2 font-mono text-[15px] font-semibold" onClick={onNavigate}>
          <span className="grid size-8 place-items-center rounded-lg bg-primary/15 text-primary">&gt;_</span>
          {!collapsed && <span>grindset</span>}
        </Link>
      </div>

      <nav className="mt-2 min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2" aria-label="Main">
        {NAV.map((item) => (
          <Item key={item.href} item={item} collapsed={collapsed} onNavigate={onNavigate} />
        ))}
      </nav>

      <div className="space-y-1 px-2 pb-3">
        {NAV_FOOTER.map((item) => (
          <Item key={item.href} item={item} collapsed={collapsed} onNavigate={onNavigate} />
        ))}
        {onToggle && (
          <button
            onClick={onToggle}
            className={cn(
              "flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm text-muted-foreground transition-colors hover:text-foreground",
              collapsed && "justify-center px-0",
            )}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <PanelLeftClose className="size-[18px]" />}
            {!collapsed && "Collapse"}
          </button>
        )}
      </div>
    </div>
  );
}

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 72 : 232 }}
      transition={{ type: "spring", stiffness: 380, damping: 38 }}
      className="glass sticky top-3 z-30 m-3 mr-0 hidden h-[calc(100dvh-1.5rem)] shrink-0 overflow-hidden rounded-3xl md:block"
    >
      <SidebarContent collapsed={collapsed} onToggle={onToggle} />
    </motion.aside>
  );
}
