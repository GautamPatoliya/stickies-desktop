'use client';

/*
 * Paper sounds: short real recordings (CC0, see renderer/public/sounds/CREDITS.md), off by default.
 * Each one was judged with earshot before it went in; moments with no recording that passed
 * (pinning, the habit stamp) stay silent on purpose: a wrong sound is worse than none.
 * Callers decide *whether* to play (setting on, not quiet hours / Focus / presenting);
 * this module only makes sure two never stack.
 */
export type PaperSound = 'arrive' | 'tap' | 'scrunch' | 'stamp' | 'fold';

/** File and playback gain per sound; gains bring each to roughly -36 LUFS (quiet). */
const FILES: Partial<Record<PaperSound, { file: string; gain: number }>> = {
  arrive: { file: 'arrive.wav', gain: 0.12 },
  scrunch: { file: 'scrunch.wav', gain: 0.53 },
  fold: { file: 'fold.wav', gain: 0.2 },
};

let ctx: AudioContext | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();
let lastAt = 0;

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function load(a: AudioContext, file: string): Promise<AudioBuffer | null> {
  let p = buffers.get(file);
  if (!p) {
    p = fetch(`/sounds/${file}`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => a.decodeAudioData(b))
      .catch(() => null);
    buffers.set(file, p);
  }
  return p;
}

/** Decode the files ahead of time so the first note doesn't arrive silent. */
export function preloadSounds() {
  const a = audio();
  if (a) for (const s of Object.values(FILES)) if (s) void load(a, s.file);
}

export function play(kind: PaperSound) {
  const s = FILES[kind];
  if (!s) return;
  const nowMs = performance.now();
  if (nowMs - lastAt < 260) return; // never stack
  lastAt = nowMs;
  const a = audio();
  if (!a) return;
  void load(a, s.file).then((buf) => {
    if (!buf) return;
    const src = a.createBufferSource();
    src.buffer = buf;
    // a touch of variety so repeats don't sound copied
    src.playbackRate.value = 0.96 + Math.random() * 0.08;
    const g = a.createGain();
    g.gain.value = s.gain;
    src.connect(g).connect(a.destination);
    src.start();
  });
}
