"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { useMounted } from "@/lib/hooks";

export function useToggleTheme() {
  const { resolvedTheme, setTheme } = useTheme();
  const { user, updateSettings } = useAuth();
  return () => {
    const next = resolvedTheme === "dark" ? "light" : "dark";
    setTheme(next);
    if (user) updateSettings({ theme: next }).catch(() => toast.error("Couldn't save theme"));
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
