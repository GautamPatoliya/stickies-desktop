'use client';

/*
 * Paper sounds, made on the fly with Web Audio (no files, nothing to download). Off by default.
 * Listened to with earshot: quiet (about -41 to -48 LUFS) but they read as taps / swishes / crackle,
 * not yet as real paper; recorded paper sounds are the planned replacement.
 * Each is short (under 300 ms) and quiet. Callers decide *whether* to play (setting on,
 * not quiet hours / Focus / presenting); this module only makes sure two never stack.
 */
export type PaperSound = 'arrive' | 'tap' | 'scrunch' | 'stamp' | 'fold';

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let lastAt = 0;

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return ctx;
}

/** A burst of filtered noise: the basic grain of every paper sound. */
function grain(a: AudioContext, at: number, dur: number, type: BiquadFilterType, freq: number, q: number, peak: number, attack = 0.004) {
  const src = a.createBufferSource();
  src.buffer = noise;
  const f = a.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start(at, Math.random() * 0.5, dur + 0.02);
  return f;
}

export function play(kind: PaperSound) {
  const nowMs = performance.now();
  if (nowMs - lastAt < 260) return; // never stack
  lastAt = nowMs;
  const a = audio();
  if (!a) return;
  const t = a.currentTime + 0.01;
  switch (kind) {
    case 'arrive':
      // paper sliding on: mid-band friction, slow swell, gently falling, a few tiny grain ticks
      grain(a, t, 0.26, 'bandpass', 2200, 0.6, 0.06, 0.09).frequency.exponentialRampToValueAtTime(1300, t + 0.26);
      for (let i = 0; i < 6; i++) grain(a, t + 0.03 + i * 0.03 + Math.random() * 0.02, 0.012, 'bandpass', 1800 + Math.random() * 1500, 2, 0.02, 0.001);
      break;
    case 'tap':
      // fingertip pressing paper onto the screen: short dry mid click, no low boom
      grain(a, t, 0.035, 'bandpass', 1400, 0.9, 0.12, 0.001);
      grain(a, t + 0.004, 0.05, 'lowpass', 2500, 0, 0.05, 0.002);
      break;
    case 'scrunch':
      // crumpled: many irregular crinkles, loudest in the middle, mostly 1-4 kHz
      for (let i = 0, n = 42; i < n; i++) {
        const at = t + 0.3 * (i / n) ** 1.2 + Math.random() * 0.01;
        const loud = Math.sin((Math.PI * i) / n) ** 0.7;
        grain(a, at, 0.006 + Math.random() * 0.022, 'bandpass', 900 + Math.random() * 3200, 0.9, (0.03 + Math.random() * 0.08) * loud + 0.001, 0.0015);
      }
      grain(a, t, 0.32, 'bandpass', 1600, 0.5, 0.015, 0.08);
      break;
    case 'stamp':
      // rubber stamp: a soft padded press plus the paper under it
      grain(a, t, 0.07, 'bandpass', 600, 0.7, 0.14, 0.003);
      grain(a, t + 0.002, 0.04, 'bandpass', 1800, 0.8, 0.05, 0.002);
      break;
    case 'fold':
      // fold: a crisp crease tick, then a short soft slide
      grain(a, t, 0.02, 'bandpass', 2600, 1.2, 0.07, 0.001);
      grain(a, t + 0.03, 0.18, 'bandpass', 1900, 0.6, 0.035, 0.05).frequency.exponentialRampToValueAtTime(2700, t + 0.21);
      break;
  }
}
