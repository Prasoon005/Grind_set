"use client";

import { EyeOff, KeyRound, Link2, Palette, ShieldCheck, User as UserIcon } from "lucide-react";
import { ConnectedAccounts } from "@/components/tracking/connected-accounts";
import { useTheme } from "next-themes";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/auth/auth-card";
import { PersonaliseSections } from "@/components/settings/personalise";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { Field, Input } from "@/components/ui/input";
import { OtpInput } from "@/components/ui/otp-input";
import { Switch } from "@/components/ui/switch";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Message, User, UserSettings } from "@/lib/types";
import { cn } from "@/lib/utils";

function Section({ title, icon: Icon, children }: { title: string; icon: React.ElementType; children: React.ReactNode }) {
  return (
    <GlassCard className="p-6">
      <h2 className="mb-5 flex items-center gap-2 font-medium">
        <Icon className="size-4 text-primary" /> {title}
      </h2>
      {children}
    </GlassCard>
  );
}

function Row({ label, description, children }: { label: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <p className="text-sm font-medium">{label}</p>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      {children}
    </div>
  );
}

function ProfileSection({ user }: { user: User }) {
  const { setUser } = useAuth();
  const [name, setName] = useState(user.display_name ?? "");
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      setUser(await api<User>("/users/me", { method: "PATCH", body: { display_name: name.trim() || null } }));
      toast.success("Profile saved");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : "Couldn't save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section title="Profile" icon={UserIcon}>
      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Display name" htmlFor="display_name">
            <Input id="display_name" value={name} onChange={(e) => setName(e.target.value)} maxLength={64} placeholder={user.username} />
          </Field>
          <Field label="Username" htmlFor="username">
            <Input id="username" value={`@${user.username}`} disabled />
          </Field>
        </div>
        <Field label="Email" htmlFor="email">
          <Input id="email" value={user.email} disabled />
        </Field>
        <Button type="submit" size="sm" loading={saving}>
          Save
        </Button>
      </form>
    </Section>
  );
}

function PreferencesSection({ user }: { user: User }) {
  const { updateSettings } = useAuth();
  const { setTheme } = useTheme();
  const s = user.settings;

  const update = (patch: Partial<UserSettings>) => updateSettings(patch).catch(() => toast.error("Couldn't save"));

  return (
    <Section title="Look and feel" icon={Palette}>
      <Row label="Theme" description="Dark first. Light is soft frosted white.">
        <div className="glass flex rounded-full p-1">
          {(["dark", "light", "system"] as const).map((t) => (
            <button
              key={t}
              onClick={() => {
                setTheme(t);
                update({ theme: t });
              }}
              className={cn(
                "rounded-full px-3 py-1 font-mono text-xs capitalize transition-colors",
                s.theme === t ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t}
            </button>
          ))}
        </div>
      </Row>
      <Row label="Motion" description="Animations, tilt and parallax. Off = simple fades.">
        <Switch checked={s.motion} onCheckedChange={(v) => update({ motion: v })} aria-label="Motion" />
      </Row>
      <Row label="Sound" description="Soft clicks and chimes. Nothing plays without your choice.">
        <Switch checked={s.sound} onCheckedChange={(v) => update({ sound: v })} aria-label="Sound" />
      </Row>
      <Row label="Volume">
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          defaultValue={s.volume}
          disabled={!s.sound}
          onPointerUp={(e) => update({ volume: Number((e.target as HTMLInputElement).value) })}
          onKeyUp={(e) => update({ volume: Number((e.target as HTMLInputElement).value) })}
          className="w-36 accent-[var(--primary)] disabled:opacity-40"
          aria-label="Volume"
        />
      </Row>
      <Row label="Daily goal" description="Problems per day.">
        <div className="flex items-center gap-2 font-mono">
          <Button variant="glass" size="icon" onClick={() => update({ daily_goal: Math.max(1, s.daily_goal - 1) })} aria-label="Decrease goal">
            −
          </Button>
          <span className="w-6 text-center tabular-nums">{s.daily_goal}</span>
          <Button variant="glass" size="icon" onClick={() => update({ daily_goal: Math.min(50, s.daily_goal + 1) })} aria-label="Increase goal">
            +
          </Button>
        </div>
      </Row>
    </Section>
  );
}

function PrivacySection({ user }: { user: User }) {
  const { updateSettings } = useAuth();
  const s = user.settings;
  const update = (patch: Partial<UserSettings>) => updateSettings(patch).catch(() => toast.error("Couldn't save"));
  return (
    <Section title="Privacy" icon={EyeOff}>
      <Row label="Invisible mode" description="Friends see you as offline.">
        <Switch checked={!!s.invisible} onCheckedChange={(v) => update({ invisible: v })} aria-label="Invisible mode" />
      </Row>
      <Row label="Share what I'm doing" description="Friends see the area you're in, such as “in the editor”. Never which problem or your code.">
        <Switch checked={s.show_activity !== false} onCheckedChange={(v) => update({ show_activity: v })} aria-label="Share activity" />
      </Row>
      <Row label="Focus music in focus mode" description="Start calm music when you enter the full screen editor.">
        <Switch checked={!!s.music_on_focus} onCheckedChange={(v) => update({ music_on_focus: v })} aria-label="Focus music in focus mode" />
      </Row>
      <p className="text-xs text-muted-foreground">Others can only ever see your username, display name, level, XP and streak.</p>
    </Section>
  );
}

function TotpSection({ user }: { user: User }) {
  const { setUser } = useAuth();
  const [setup, setSetup] = useState<{ secret: string; otpauth_uri: string } | null>(null);
  const [disabling, setDisabling] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const reset = () => {
    setSetup(null);
    setDisabling(false);
    setCode("");
    setError(null);
  };

  async function start() {
    setLoading(true);
    try {
      setSetup(await api("/auth/totp/setup", { method: "POST" }));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : "Couldn't start setup");
    } finally {
      setLoading(false);
    }
  }

  async function confirm(value = code) {
    if (value.length !== 6) return;
    setLoading(true);
    setError(null);
    try {
      const path = disabling ? "/auth/totp/disable" : "/auth/totp/enable";
      setUser(await api<User>(path, { method: "POST", body: { code: value } }));
      toast.success(disabling ? "Authenticator removed" : "Authenticator enabled");
      reset();
    } catch (err) {
      setCode("");
      setError(err instanceof ApiError ? err.detail : "Invalid code");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Section title="Two-step login" icon={ShieldCheck}>
      {!setup && !disabling && (
        <Row
          label="Authenticator app"
          description={user.totp_enabled ? "On. You'll enter a code after your password." : "Optional. Google Authenticator, Authy, 1Password..."}
        >
          {user.totp_enabled ? (
            <Button variant="outline" size="sm" onClick={() => setDisabling(true)}>
              Turn off
            </Button>
          ) : (
            <Button size="sm" onClick={start} loading={loading}>
              Set up
            </Button>
          )}
        </Row>
      )}

      {(setup || disabling) && (
        <div className="space-y-4">
          {setup && (
            <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
              <div className="rounded-2xl bg-white p-3">
                <QRCodeSVG value={setup.otpauth_uri} size={148} />
              </div>
              <div className="text-sm">
                <p>1. Scan this QR code with your authenticator app.</p>
                <p className="mt-2 text-muted-foreground">Can&apos;t scan? Enter this key:</p>
                <code className="mt-1 block break-all rounded-lg bg-foreground/[0.06] px-2 py-1 font-mono text-xs">{setup.secret}</code>
                <p className="mt-3">2. Enter the 6-digit code it shows.</p>
              </div>
            </div>
          )}
          {disabling && <p className="text-sm text-muted-foreground">Enter a code from your authenticator app to turn it off.</p>}
          <div className="max-w-xs">
            <OtpInput value={code} onChange={setCode} onComplete={confirm} invalid={!!error} disabled={loading} />
          </div>
          <FormError message={error} />
          <div className="flex gap-2">
            <Button size="sm" onClick={() => confirm()} loading={loading} disabled={code.length !== 6}>
              {disabling ? "Turn off" : "Enable"}
            </Button>
            <Button size="sm" variant="ghost" onClick={reset}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </Section>
  );
}

function PasswordSection() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api<Message>("/users/me/password", {
        method: "POST",
        body: { current_password: current, new_password: next },
      });
      toast.success(res.message);
      setCurrent("");
      setNext("");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Couldn't change password");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Section title="Password" icon={KeyRound}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Current password" htmlFor="current">
            <Input id="current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
          </Field>
          <Field label="New password" htmlFor="new">
            <Input id="new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />
          </Field>
        </div>
        <FormError message={error} />
        <Button type="submit" size="sm" loading={loading}>
          Change password
        </Button>
      </form>
    </Section>
  );
}

export default function SettingsPage() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <div className="space-y-4 pt-2">
      <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
      {/* Cards flow into two columns on wide screens, so neither side is left empty. */}
      <div className="gap-4 xl:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid">
      <ProfileSection user={user} />
      <Section title="Connected platforms" icon={Link2}>
        <ConnectedAccounts />
      </Section>
      <PreferencesSection user={user} />
      <PersonaliseSections />
      <PrivacySection user={user} />
      <TotpSection user={user} />
      <PasswordSection />
      </div>
    </div>
  );
}
