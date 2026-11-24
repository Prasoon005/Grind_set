"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { useMounted } from "@/lib/hooks";

export function useToggleTheme() {
  const { resolvedTheme, setTheme } = useTheme();
  const { user, updateSettings } = useAuth();
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  return () => {
    const next = resolvedTheme === "dark" ? "light" : "dark";
    setTheme(next); // instant
    if (!user) return;
    // Rapid toggles: save only the final choice.
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => updateSettings({ theme: next }).catch(() => toast.error("Couldn't save theme")), 600);
  };
}

export function ThemeToggle() {
  const { resolvedTheme } = useTheme();
  const toggle = useToggleTheme();
  const mounted = useMounted();

  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label="Toggle theme">
      {mounted && resolvedTheme === "light" ? <Moon /> : <Sun />}
    </Button>
  );
}
