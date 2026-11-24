"use client";

import { MotionConfig } from "motion/react";
import { ThemeProvider, useTheme } from "next-themes";
import { useEffect } from "react";
import { Toaster } from "sonner";
import { AuthProvider, useAuth } from "@/lib/auth";

/** Keeps <html data-motion> and the theme in sync with the user's saved settings. */
function SettingsSync({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { setTheme, resolvedTheme } = useTheme();
  const motionOn = user?.settings.motion ?? true;
  const savedTheme = user?.settings.theme;

  useEffect(() => {
    document.documentElement.dataset.motion = motionOn ? "on" : "off";
  }, [motionOn]);

  useEffect(() => {
    if (savedTheme) setTheme(savedTheme);
  }, [savedTheme, setTheme]);

  // Days, streaks and the heatmap follow the user's local timezone: keep it in sync with the browser.
  const { updateSettings } = useAuth();
  const savedTz = user?.settings.timezone;
  useEffect(() => {
    if (!user) return;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz !== savedTz) updateSettings({ timezone: tz }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, savedTz]);

  return (
    <MotionConfig reducedMotion={motionOn ? "user" : "always"}>
      {children}
      <Toaster
        theme={(resolvedTheme as "dark" | "light") ?? "dark"}
        position="bottom-right"
        toastOptions={{ className: "!glass-strong !rounded-2xl !text-foreground !border-[var(--glass-border)]" }}
      />
    </MotionConfig>
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
      <AuthProvider>
        <SettingsSync>{children}</SettingsSync>
      </AuthProvider>
    </ThemeProvider>
  );
}
