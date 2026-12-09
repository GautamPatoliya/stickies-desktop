import { PIN_COLORS, type Hold, type NoteLook } from './types';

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
    ...randomHold(rand),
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

/** Most notes are taped, some pinned, a few clipped. Chosen once at creation and saved. */
export function randomHold(rand: () => number = Math.random): { hold: Hold; pinColor: string } {
  const r = rand();
  return { hold: r < 0.6 ? 'tape' : r < 0.88 ? 'pin' : 'clip', pinColor: PIN_COLORS[Math.floor(rand() * PIN_COLORS.length)] };
}

/**
 * Notes saved before holds were stored: give them exactly what they showed then
 * (about 3 in 10 pinned, picked from tearSeed), so nothing on anyone's wall changes.
 */
export function legacyHold(tearSeed: number): { hold: Hold; pinColor: string } {
  const OLD = ['#cf5a43', '#2f2a24', '#c49a3a', '#4f7f8c'];
  const h = Math.abs(Math.floor(tearSeed)) % 1000;
  return h % 10 < 3 ? { hold: 'pin', pinColor: OLD[Math.floor(h / 10) % OLD.length] } : { hold: 'tape', pinColor: PIN_COLORS[h % PIN_COLORS.length] };
}
