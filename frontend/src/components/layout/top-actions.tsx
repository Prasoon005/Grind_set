"use client";

/** Top-bar buttons: whole-app full screen and "explain this page". */
import { CircleHelp, Maximize, Minimize } from "lucide-react";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { useTour } from "@/components/onboarding/tour";
import { Button } from "@/components/ui/button";

function subscribe(cb: () => void) {
  document.addEventListener("fullscreenchange", cb);
  return () => document.removeEventListener("fullscreenchange", cb);
}

export function useFullscreen() {
  const active = useSyncExternalStore(subscribe, () => !!document.fullscreenElement, () => false);
  const toggle = () => {
    const action = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
    if (!action) toast("Full screen isn't available in this browser.");
    else void action.catch(() => toast("The browser blocked full screen."));
  };
  return { active, toggle };
}

export function FullscreenButton() {
  const { active, toggle } = useFullscreen();
  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label={active ? "Exit full screen" : "Full screen"} title={active ? "Exit full screen (Esc)" : "Full screen"} className="shrink-0" data-tour="fullscreen">
      {active ? <Minimize /> : <Maximize />}
    </Button>
  );
}

export function GuideButton() {
  const { explainPage } = useTour();
  return (
    <Button variant="ghost" size="icon" onClick={explainPage} aria-label="Explain this page" title="Explain this page" className="shrink-0">
      <CircleHelp />
    </Button>
  );
}
