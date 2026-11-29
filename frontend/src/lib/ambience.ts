/**
 * Calm focus music and ambience, generated live with WebAudio (no audio files, nothing to license).
 * One engine for the whole app, so it keeps playing while you move between pages.
 * It only ever starts from a click (and stops when you say so).
 */

export const CHANNELS = [
  { id: "pad", name: "Calm chords" },
  { id: "keys", name: "Soft keys" },
  { id: "rain", name: "Rain" },
  { id: "waves", name: "Ocean waves" },
  { id: "fire", name: "Fireplace" },
] as const;
export type ChannelId = (typeof CHANNELS)[number]["id"];
export type Mix = Record<ChannelId, number>;

export const PRESETS: { id: string; name: string; mix: Mix }[] = [
  { id: "calm", name: "Calm focus", mix: { pad: 0.6, keys: 0.35, rain: 0, waves: 0, fire: 0 } },
  { id: "rainy", name: "Rainy night", mix: { pad: 0.3, keys: 0.2, rain: 0.6, waves: 0, fire: 0 } },
  { id: "cosy", name: "Cosy fire", mix: { pad: 0.25, keys: 0.3, rain: 0.15, waves: 0, fire: 0.6 } },
  { id: "shore", name: "Sea shore", mix: { pad: 0.35, keys: 0, rain: 0, waves: 0.7, fire: 0 } },
];

const KEY = "grindset:ambience";
type Saved = { mix: Mix; volume: number };
const DEFAULT: Saved = { mix: PRESETS[0].mix, volume: 0.6 };

type State = Saved & { playing: boolean };
let state: State | null = null;
const listeners = new Set<() => void>();

function load(): State {
  if (state) return state;
  let saved = DEFAULT;
  try {
    saved = { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    /* corrupted storage: use defaults */
  }
  state = { ...saved, playing: false };
  return state;
}

function set(next: Partial<State>) {
  state = { ...load(), ...next };
  localStorage.setItem(KEY, JSON.stringify({ mix: state.mix, volume: state.volume }));
  listeners.forEach((l) => l());
}

export const subscribeAmbience = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
export const ambienceState = (): State => load();
const SERVER: State = { ...DEFAULT, playing: false };
export const serverAmbience = () => SERVER;

/* ---------------- engine ---------------- */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let analyser: AnalyserNode | null = null;
const gains = new Map<ChannelId, GainNode>();
let timers: ReturnType<typeof setTimeout>[] = [];
let sources: AudioScheduledSourceNode[] = [];

export const ambienceAnalyser = () => analyser;

function noise(audio: AudioContext, kind: "white" | "brown") {
  const buffer = audio.createBuffer(1, audio.sampleRate * 3, audio.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = kind === "white" ? white : last * 3.5;
  }
  const src = audio.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  return src;
}

function filter(audio: AudioContext, type: BiquadFilterType, frequency: number) {
  const f = audio.createBiquadFilter();
  f.type = type;
  f.frequency.value = frequency;
  return f;
}

function note(audio: AudioContext, out: AudioNode, freq: number, at: number, attack: number, hold: number, peak: number, type: OscillatorType = "sine") {
  const osc = audio.createOscillator();
  const g = audio.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + hold);
  osc.connect(g).connect(out);
  osc.start(at);
  osc.stop(at + attack + hold + 0.1);
}

// Slow, consonant progression (C maj7, A min7, F maj7, G6).
const CHORDS = [
  [130.81, 196, 246.94, 329.63],
  [110, 164.81, 261.63, 329.63],
  [87.31, 174.61, 220, 329.63],
  [98, 196, 246.94, 293.66],
];
const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];

function every(ms: () => number, run: () => void) {
  const tick = () => {
    run();
    timers.push(setTimeout(tick, ms()));
  };
  tick();
}

function build(audio: AudioContext, out: Map<ChannelId, GainNode>) {
  const loop = (src: AudioBufferSourceNode, ...chain: AudioNode[]) => {
    chain.reduce<AudioNode>((from, to) => (from.connect(to), to), src);
    src.start();
    sources.push(src);
  };

  // pad
  const soften = filter(audio, "lowpass", 900);
  soften.connect(out.get("pad")!);
  let chord = 0;
  every(() => 7000, () => {
    CHORDS[chord++ % CHORDS.length].forEach((f) => {
      note(audio, soften, f, audio.currentTime, 2.5, 6, 0.09, "triangle");
      note(audio, soften, f * 1.003, audio.currentTime, 3, 5.5, 0.05);
    });
  });

  // soft keys: sparse pentatonic notes with an echo
  const echo = audio.createDelay(1);
  echo.delayTime.value = 0.45;
  const feedback = audio.createGain();
  feedback.gain.value = 0.35;
  echo.connect(feedback).connect(echo);
  echo.connect(out.get("keys")!);
  every(() => 1400 + Math.random() * 2600, () => {
    const f = PENTATONIC[Math.floor(Math.random() * PENTATONIC.length)] / (Math.random() < 0.4 ? 2 : 1);
    note(audio, out.get("keys")!, f, audio.currentTime, 0.02, 1.8, 0.12);
    note(audio, echo, f, audio.currentTime, 0.02, 0.8, 0.06);
  });

  // rain
  loop(noise(audio, "white"), filter(audio, "highpass", 500), filter(audio, "lowpass", 3500), scaled(audio, 0.18), out.get("rain")!);

  // waves: brown noise swelling slowly
  const swell = scaled(audio, 0.5);
  const lfo = audio.createOscillator();
  lfo.frequency.value = 0.09;
  const depth = scaled(audio, 0.4);
  lfo.connect(depth).connect(swell.gain);
  lfo.start();
  sources.push(lfo);
  loop(noise(audio, "brown"), filter(audio, "lowpass", 700), swell, out.get("waves")!);

  // fireplace: low rumble plus random crackles
  loop(noise(audio, "brown"), filter(audio, "lowpass", 300), scaled(audio, 0.35), out.get("fire")!);
  const crackle = noise(audio, "white");
  const snap = scaled(audio, 0);
  loop(crackle, filter(audio, "highpass", 2200), snap, out.get("fire")!);
  every(() => 60 + Math.random() * 380, () => {
    const t = audio.currentTime;
    snap.gain.setValueAtTime(Math.random() * 0.35, t);
    snap.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
  });
}

function scaled(audio: AudioContext, value: number) {
  const g = audio.createGain();
  g.gain.value = value;
  return g;
}

function applyLevels(seconds = 0.4) {
  if (!ctx || !master) return;
  const s = load();
  master.gain.setTargetAtTime(s.playing ? s.volume : 0, ctx.currentTime, seconds);
  for (const [id, g] of gains) g.gain.setTargetAtTime(s.mix[id], ctx.currentTime, 0.3);
}

export function startAmbience() {
  if (load().playing) return;
  ctx ??= new AudioContext();
  void ctx.resume();
  if (!master) {
    master = scaled(ctx, 0);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 64;
    master.connect(analyser).connect(ctx.destination);
  }
  gains.clear();
  for (const c of CHANNELS) {
    const g = scaled(ctx, 0);
    g.connect(master);
    gains.set(c.id, g);
  }
  build(ctx, gains);
  set({ playing: true });
  applyLevels(1.2); // fade in
}

export function stopAmbience() {
  if (!load().playing) return;
  set({ playing: false });
  applyLevels(0.35); // fade out
  timers.forEach(clearTimeout);
  timers = [];
  const ending = sources;
  sources = [];
  const old = [...gains.values()];
  setTimeout(() => {
    ending.forEach((s) => s.stop());
    old.forEach((g) => g.disconnect());
  }, 1500);
}

export function setMix(mix: Mix) {
  set({ mix });
  applyLevels();
}
export function setVolume(volume: number) {
  set({ volume });
  applyLevels(0.1);
}
