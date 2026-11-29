"use client";

/**
 * Micro-interaction feedback (spec §4, §5): confetti + soft chime on a solve, soft click on key actions.
 * Sounds are synthesised with WebAudio (no files), and only play if the user has sound on.
 * Confetti is skipped when motion is off or the OS asks for reduced motion.
 */
import type { UserSettings } from "./types";

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function tone(freq: number, start: number, dur: number, gain: number, type: OscillatorType = "sine") {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime + start;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

const soundOn = (s?: Pick<UserSettings, "sound" | "volume">) => !!s?.sound && (s.volume ?? 0) > 0;

/** Soft rising two-note chime (C6 -> G6). */
export function chime(s?: Pick<UserSettings, "sound" | "volume">) {
  if (!soundOn(s)) return;
  const v = 0.18 * (s!.volume ?? 0.6);
  tone(1046.5, 0, 0.5, v);
  tone(1568, 0.12, 0.7, v * 0.9);
  tone(2093, 0.24, 0.8, v * 0.35, "triangle");
}

export function click(s?: Pick<UserSettings, "sound" | "volume">) {
  if (!soundOn(s)) return;
  tone(1800, 0, 0.05, 0.05 * (s!.volume ?? 0.6), "triangle");
}

/** Gentle descending tone (timer end). */
export function timerTone(s?: Pick<UserSettings, "sound" | "volume">) {
  if (!soundOn(s)) return;
  const v = 0.15 * (s!.volume ?? 0.6);
  tone(880, 0, 0.6, v);
  tone(659.3, 0.18, 0.9, v);
}

function motionAllowed() {
  return (
    typeof window !== "undefined" &&
    document.documentElement.dataset.motion !== "off" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Confetti burst from a point (defaults to the centre). Palette = syntax colours. */
export async function confetti(origin?: { x: number; y: number }, big = false) {
  if (!motionAllowed()) return;
  const { default: fire } = await import("canvas-confetti");
  const colors = ["#c792ea", "#a5e075", "#82aaff", "#f78c6c", "#ffffff"];
  const o = origin ?? { x: 0.5, y: 0.55 };
  fire({ particleCount: big ? 140 : 70, spread: big ? 100 : 70, startVelocity: big ? 45 : 32, origin: o, colors, scalar: 0.9, ticks: 160, disableForReducedMotion: true });
  if (big) setTimeout(() => fire({ particleCount: 80, spread: 120, startVelocity: 30, origin: o, colors, scalar: 0.8, ticks: 180 }), 180);
}

/** Origin for confetti from an element's centre. */
export function originOf(el: Element | null | undefined) {
  if (!el) return undefined;
  const r = el.getBoundingClientRect();
  return { x: (r.left + r.width / 2) / window.innerWidth, y: (r.top + r.height / 2) / window.innerHeight };
}

/** Two quick notes: something arrived. */
export function ping(s?: Pick<UserSettings, "sound" | "volume">) {
  if (!soundOn(s)) return;
  const v = 0.12 * (s!.volume ?? 0.6);
  tone(784, 0, 0.14, v);
  tone(1175, 0.09, 0.22, v);
}

/** A soft rising blip between tour steps. */
export function tourStep(s?: Pick<UserSettings, "sound" | "volume">) {
  if (!soundOn(s)) return;
  const v = 0.09 * (s!.volume ?? 0.6);
  tone(523.25, 0, 0.12, v, "triangle");
  tone(659.25, 0.07, 0.16, v, "triangle");
}
