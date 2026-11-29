import {
  BarChart3,
  Brain,
  Building2,
  CalendarDays,
  Code2,
  Database,
  Headphones,
  LayoutDashboard,
  Layers,
  ListChecks,
  NotebookPen,
  Settings,
  Swords,
  Trophy,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Module that ships this screen; items from later modules render as "soon". */
  module: number;
};

/** Bump when a module ships so its nav item turns on. */
export const SHIPPED_MODULE = 9;

export const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, module: 0 },
  { href: "/topics", label: "Topics", icon: Layers, module: 1 },
  { href: "/problems", label: "Problems", icon: ListChecks, module: 1 },
  { href: "/revise", label: "Revise", icon: Brain, module: 5 },
  { href: "/editor", label: "Editor", icon: Code2, module: 3 },
  { href: "/notes", label: "Notes", icon: NotebookPen, module: 4 },
  { href: "/practice", label: "Practice", icon: Swords, module: 6 },
  { href: "/companies", label: "Companies", icon: Building2, module: 7 },
  { href: "/rooms", label: "Focus Rooms", icon: Headphones, module: 9 },
  { href: "/leagues", label: "Leagues", icon: Trophy, module: 8 },
  { href: "/analytics", label: "Analytics", icon: BarChart3, module: 9 },
  { href: "/contests", label: "Contests", icon: CalendarDays, module: 9 },
  { href: "/library", label: "SQL & GATE", icon: Database, module: 9 },
];

export const NAV_FOOTER: NavItem[] = [{ href: "/settings", label: "Settings", icon: Settings, module: 0 }];

export const isShipped = (item: NavItem) => item.module <= SHIPPED_MODULE;
