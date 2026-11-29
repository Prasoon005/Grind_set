"use client";

/** Settings sections: accent colour, voice, dashboard layout and the tour. */
import { Compass, LayoutGrid, Lock, Paintbrush, Play, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { useTour } from "@/components/onboarding/tour";
import { useGameProfile } from "@/components/social/watcher";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/lib/auth";
import { chime } from "@/lib/feedback";
import { ACCENTS, WIDGETS, type WidgetId } from "@/lib/personalise";
import type { UserSettings } from "@/lib/types";
import { cn } from "@/lib/utils";
import { speak, useEnglishVoices } from "@/lib/voice";

function useUpdate() {
  const { updateSettings } = useAuth();
  return (patch: Partial<UserSettings>) => updateSettings(patch).catch(() => toast.error("Couldn't save"));
}

function Heading({ icon: Icon, children }: { icon: React.ElementType; children: React.ReactNode }) {
  return (
    <h2 className="mb-4 flex items-center gap-2 font-medium">
      <Icon className="size-4 text-primary" /> {children}
    </h2>
  );
}

function Toggle({ label, description, checked, onChange, disabled }: { label: string; description?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div>
        <p className="text-sm font-medium">{label}</p>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} disabled={disabled} />
    </div>
  );
}

export function PersonaliseSections() {
  const { user } = useAuth();
  const { data: game } = useGameProfile();
  const voices = useEnglishVoices();
  const update = useUpdate();
  const { start } = useTour();
  if (!user) return null;
  const s = user.settings;
  const level = game?.level ?? user.level ?? 1;
  const hidden = s.hidden_widgets ?? [];
  const sample = "Hello. This is how I will sound when I guide you and interview you.";

  return (
    <>
      <GlassCard className="p-6">
        <Heading icon={Paintbrush}>Accent colour</Heading>
        <p className="mb-3 text-xs text-muted-foreground">Level up to unlock more. You are level {level}.</p>
        <div className="flex flex-wrap gap-3">
          {ACCENTS.map((a) => {
            const locked = level < a.level;
            const on = (s.accent ?? "violet") === a.id;
            return (
              <button
                key={a.id}
                disabled={locked}
                aria-pressed={on}
                onClick={() => {
                  void update({ accent: a.id });
                  chime(s);
                }}
                className={cn("flex flex-col items-center gap-1.5 rounded-2xl border px-3 py-2.5 text-xs transition-all", on ? "border-primary bg-primary/10" : "border-[var(--glass-border)]", locked && "opacity-45")}
              >
                <span className="grid size-9 place-items-center rounded-full" style={{ background: a.swatch }}>
                  {locked && <Lock className="size-4 text-black/70" />}
                </span>
                {a.name}
                <span className="font-mono text-[10px] text-muted-foreground">{locked ? `Lv ${a.level}` : on ? "active" : "unlocked"}</span>
              </button>
            );
          })}
        </div>
      </GlassCard>

      <GlassCard className="p-6">
        <Heading icon={Volume2}>Voice and sounds</Heading>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Voice</span>
          <select
            value={s.voice_name ?? ""}
            onChange={(e) => {
              void update({ voice_name: e.target.value });
              speak(sample, { voiceName: e.target.value });
            }}
            className="h-10 w-full max-w-md rounded-full border border-input bg-[var(--background)] px-3.5 text-sm"
          >
            <option value="">Clearest available (recommended)</option>
            {voices.map((v) => (
              <option key={v.name} value={v.name}>
                {v.name.replace(/^(Microsoft|Google) /, "")} ({v.lang})
              </option>
            ))}
          </select>
        </label>
        <p className="mt-1 text-xs text-muted-foreground">Voices come from your browser. Microsoft Edge has the clearest ones, named &quot;Natural&quot;.</p>
        <label className="mt-4 block max-w-md text-sm">
          <span className="mb-1 flex justify-between font-medium">
            Speed <span className="font-mono text-xs text-muted-foreground">{(s.speech_rate ?? 0.95).toFixed(2)}×</span>
          </span>
          <input type="range" min={0.7} max={1.3} step={0.05} defaultValue={s.speech_rate ?? 0.95} onPointerUp={(e) => void update({ speech_rate: Number((e.target as HTMLInputElement).value) })} onKeyUp={(e) => void update({ speech_rate: Number((e.target as HTMLInputElement).value) })} className="w-full accent-[var(--primary)]" />
        </label>
        <Button size="sm" variant="glass" className="mt-3" onClick={() => speak(sample)}>
          <Play /> Test voice
        </Button>
        <div className="mt-3 border-t pt-2">
          <Toggle label="Read guides aloud" description="Narrates the tour and page guides." checked={!!s.narration} onChange={(v) => void update({ narration: v })} />
          <Toggle label="Button sounds" description="A soft click on buttons. Needs Sound to be on." checked={s.ui_sounds !== false} onChange={(v) => void update({ ui_sounds: v })} disabled={!s.sound} />
        </div>
      </GlassCard>

      <GlassCard className="p-6">
        <Heading icon={LayoutGrid}>Your dashboard</Heading>
        <div className="grid gap-x-8 sm:grid-cols-2">
          {WIDGETS.map(([id, label]) => (
            <Toggle
              key={id}
              label={label}
              checked={!hidden.includes(id)}
              onChange={(show) => void update({ hidden_widgets: show ? hidden.filter((x) => x !== id) : [...hidden, id as WidgetId] })}
            />
          ))}
        </div>
      </GlassCard>

      <GlassCard className="flex flex-wrap items-center gap-3 p-6">
        <div className="mr-auto">
          <Heading icon={Compass}>Guided tour</Heading>
          <p className="-mt-3 text-xs text-muted-foreground">A walk through every part of Grindset.</p>
        </div>
        <Button onClick={start}>
          <Play /> Replay the tour
        </Button>
      </GlassCard>
    </>
  );
}
