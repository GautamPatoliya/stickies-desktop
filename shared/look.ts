import type { NoteLook } from './types';

/** Seeded RNG so a note's tear is the same on every render. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

export function randomLook(rand: () => number = Math.random): NoteLook {
  const sign = rand() < 0.5 ? -1 : 1;
  return {
    tilt: Math.round((rand() * 5 - 2.5) * 10) / 10,
    tapeX: Math.round(30 + rand() * 40),
    tapeW: Math.round(56 + rand() * 28),
    tapeAngle: Math.round(sign * (2 + rand() * 5) * 10) / 10,
    tearSeed: Math.floor(rand() * 1e9),
  };
}

/** Ragged clip-path for torn paper; leaves room above the note for tape. */
export function tearPath(seed: number, sides: { bottom?: boolean; right?: boolean }): string {
  const r = rng(seed);
  const pts: string[] = ['0 -40px', '100% -40px'];
  if (sides.right) for (let y = 0; y <= 100; y += 4) pts.push(`calc(100% - ${(r() * 5).toFixed(1)}px) ${y}%`);
  else pts.push(`100% calc(100% - ${sides.bottom ? 4 : 0}px)`);
  if (sides.bottom) for (let x = 100; x >= 0; x -= 3) pts.push(`${x}% calc(100% - ${(r() * 7).toFixed(1)}px)`);
  else pts.push('0 100%');
  return `polygon(${pts.join(',')})`;
}

const PIN_COLORS = ['#cf5a43', '#2f2a24', '#c49a3a', '#4f7f8c'];

/**
 * About three in ten notes hang from a push pin instead of tape. Decided by the saved look,
 * so a note keeps its pin (and pin color) forever; nothing new is stored.
 */
export function pinOf(look: NoteLook): string | null {
  const h = Math.abs(Math.floor(look.tearSeed)) % 1000;
  return h % 10 < 3 ? PIN_COLORS[Math.floor(h / 10) % PIN_COLORS.length] : null;
}
