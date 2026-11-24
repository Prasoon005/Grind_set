"use client";

/**
 * Voice (spec §5) with the browser's free Web Speech API.
 * - useSpeechRecognition: dictation (Hinglish voice notes, voice commands). Chrome/Edge support it.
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

/** "en-IN" keeps Hinglish in Roman script; "hi-IN" writes Hindi words in Devanagari. */
export type SpeechLang = "en-IN" | "hi-IN" | "en-US";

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

export function speak(text: string, opts: { enabled?: boolean; volume?: number } = {}) {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || opts.enabled === false) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-IN";
  u.rate = 1.05;
  u.volume = opts.volume ?? 0.8;
  window.speechSynthesis.speak(u);
}
