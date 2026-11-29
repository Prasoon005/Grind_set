"use client";

/**
 * Voice (spec §5) with the browser's free Web Speech API.
 * - useSpeechRecognition: dictation (voice notes, voice commands). Chrome/Edge support it.
 * - speak: short spoken replies (speech synthesis).
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function getRecognitionCtor(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechSupported() {
  return getRecognitionCtor() !== null;
}

const noopSubscribe = () => () => {};
/** Hydration-safe: false on the server and during hydration, the real answer after. */
export function useSpeechSupported() {
  return useSyncExternalStore(noopSubscribe, speechSupported, () => false);
}

/** Accent used for dictation. */
export type SpeechLang = "en-IN" | "en-US";

export function useSpeechRecognition({ lang = "en-IN", continuous = true, onFinal }: { lang?: SpeechLang; continuous?: boolean; onFinal?: (text: string) => void } = {}) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const onFinalRef = useRef(onFinal);
  useEffect(() => {
    onFinalRef.current = onFinal;
  }, [onFinal]);

  const stop = useCallback(() => {
    rec.current?.stop();
  }, []);

  const start = useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      setError("Voice needs Chrome or Edge (Web Speech API).");
      return;
    }
    rec.current?.abort();
    const r = new Ctor();
    r.lang = lang;
    r.continuous = continuous;
    r.interimResults = true;
    r.onresult = (e) => {
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        const text = res[0].transcript;
        if (res.isFinal) onFinalRef.current?.(text.trim());
        else live += text;
      }
      setInterim(live);
    };
    r.onerror = (e) => {
      setError(e.error === "not-allowed" ? "Microphone permission denied." : e.error === "no-speech" ? "Didn't hear anything." : `Voice error: ${e.error}`);
    };
    r.onend = () => {
      setListening(false);
      setInterim("");
    };
    rec.current = r;
    setError(null);
    setListening(true);
    r.start();
  }, [lang, continuous]);

  useEffect(() => () => rec.current?.abort(), []);

  const supported = useSpeechSupported();
  return { listening, interim, error, start, stop, supported };
}

/* ---------- speech output ---------- */

/** Higher is clearer. Neural "Natural"/"Online" voices (Edge) and Google voices (Chrome) beat the old desktop ones. */
function voiceScore(v: SpeechSynthesisVoice) {
  const name = v.name.toLowerCase();
  const quality = /natural|neural/.test(name) ? 100 : /online/.test(name) ? 70 : /google/.test(name) ? 60 : v.localService ? 10 : 30;
  const accent = /en[-_]us/i.test(v.lang) ? 4 : /en[-_]gb/i.test(v.lang) ? 3 : /en[-_]in/i.test(v.lang) ? 2 : 1;
  return quality + accent;
}

/** English voices only, clearest first. */
export function englishVoices(all: SpeechSynthesisVoice[]) {
  return all.filter((v) => /^en([-_]|$)/i.test(v.lang)).sort((a, b) => voiceScore(b) - voiceScore(a));
}

const NO_VOICES: SpeechSynthesisVoice[] = [];

/** The browser loads its voice list late, so this updates when it arrives. */
export function useEnglishVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(NO_VOICES);
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const load = () => setVoices(englishVoices(window.speechSynthesis.getVoices()));
    const first = setTimeout(load, 0);
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => {
      clearTimeout(first);
      window.speechSynthesis.removeEventListener("voiceschanged", load);
    };
  }, []);
  return voices;
}

/** Makes symbols pronounceable. */
const readable = (text: string) =>
  text
    .replace(/\bO\(([^()]*(?:\([^()]*\))?[^()]*)\)/g, "O of $1")
    .replace(/\^2\b/g, " squared")
    .replace(/\^/g, " to the ")
    .replace(/<=/g, " at most ")
    .replace(/>=/g, " at least ")
    .replace(/[`*_#]/g, "");

let prefs: { voiceName?: string | null; rate?: number; volume?: number } = {};
/** The person's chosen voice and speed, used by everything that talks. */
export function setSpeechPrefs(next: typeof prefs) {
  prefs = next;
}

export function stopSpeaking() {
  if (typeof window !== "undefined") window.speechSynthesis?.cancel();
}

export function speak(text: string, opts: { enabled?: boolean; volume?: number; rate?: number; voiceName?: string | null } = {}) {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || opts.enabled === false) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const voices = englishVoices(synth.getVoices());
  const voice = voices.find((v) => v.name === (opts.voiceName ?? prefs.voiceName)) ?? voices[0];
  // One utterance per sentence: clearer pauses, and Chrome cuts long utterances off.
  for (const part of readable(text).match(/[^.?!\n]+[.?!]*/g) ?? []) {
    if (!part.trim()) continue;
    const u = new SpeechSynthesisUtterance(part.trim());
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? "en-US";
    u.rate = opts.rate ?? prefs.rate ?? 0.95;
    u.volume = opts.volume ?? prefs.volume ?? 0.9;
    synth.speak(u);
  }
}
