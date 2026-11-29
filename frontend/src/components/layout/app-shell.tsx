"use client";

import { AnimatePresence, motion } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { CommandPaletteProvider } from "@/components/layout/command-palette";
import { AddProblemProvider } from "@/components/problems/add-problem";
import { AutoSync } from "@/components/tracking/connected-accounts";
import { ProblemDrawerProvider } from "@/components/tracking/problem-drawer";
import { TimerPill } from "@/components/tracking/timer-pill";
import { TimerProvider } from "@/lib/tracking";
import { ActivityIndicator } from "@/components/layout/activity";
import { Shortcuts } from "@/components/layout/shortcuts";
import { Sidebar } from "@/components/layout/sidebar";
import { TourProvider } from "@/components/onboarding/tour";
import { GameWatcher } from "@/components/social/watcher";
import { Topbar } from "@/components/layout/topbar";
import { TerminalBoot } from "@/components/ui/loaders";
import { useAuth } from "@/lib/auth";
import { useMounted, useStoredFlag } from "@/lib/hooks";
import { cn } from "@/lib/utils";

const COLLAPSE_KEY = "grindset:sidebar-collapsed";
const BOOTED_KEY = "grindset:booted";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const mounted = useMounted();
  const [collapsed, setCollapsed] = useStoredFlag(COLLAPSE_KEY);
  // Terminal boot plays once per browser session (first app load), not on every reload.
  const [booted, setBooted] = useStoredFlag(BOOTED_KEY, "session");

  useEffect(() => {
    if (status === "anonymous") router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [status, router, pathname]);

  const toggle = () => setCollapsed(!collapsed);

  // The shell always renders (instant navigation, no dropped segments); pages render nothing until
  // `user` is loaded. On the first load of a browser session, the terminal boot overlays the shell.
  const showBoot = mounted && !booted && status !== "anonymous";

  return (
    <>
      <AnimatePresence>
        {showBoot && <TerminalBoot key="boot" done={status === "authenticated"} onFinished={() => setBooted(true)} />}
      </AnimatePresence>

      <div
        className="transition-opacity duration-500"
        style={{ opacity: showBoot ? 0 : 1 }}
        aria-hidden={showBoot || undefined}
        inert={showBoot || undefined}
      >
        <TimerProvider>
        <ProblemDrawerProvider>
        <AddProblemProvider>
        <TourProvider>
        <CommandPaletteProvider>
          <div className="flex min-h-dvh">
            <Sidebar collapsed={collapsed} onToggle={toggle} />
            <div className="flex min-w-0 flex-1 flex-col">
              <Topbar />
              <AnimatePresence mode="wait">
                <motion.main
                  key={pathname}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                  className={cn("mx-auto w-full flex-1 px-4 md:px-6", pathname === "/editor" ? "max-w-none pb-2" : pathname === "/rooms" ? "max-w-[100rem] pb-12" : "max-w-6xl pb-12")}
                >
                  {children}
                </motion.main>
              </AnimatePresence>
            </div>
          </div>
          <TimerPill />
          <AutoSync />
          <GameWatcher />
          <ActivityIndicator />
          <Shortcuts />
        </CommandPaletteProvider>
        </TourProvider>
        </AddProblemProvider>
        </ProblemDrawerProvider>
        </TimerProvider>
      </div>
    </>
  );
}
