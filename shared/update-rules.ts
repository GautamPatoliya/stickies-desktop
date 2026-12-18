import type { UpdateState } from './types';

/**
 * When to look for a new version, and when to tell someone about it.
 * Stickies sits in the tray for days, starts before the Wi-Fi does, and is often never opened:
 * every rule here exists because one of those used to hide an update.
 */

const MIN = 60_000;
/** after a check that worked */
export const CHECK_EVERY = 2 * 60 * MIN;
/** waking up or opening the window looks again if the last good check is older than this */
export const STALE_AFTER = 30 * MIN;

/** After a failed check (no Wi-Fi yet at login, VPN, proxy): soon, then further apart. */
export function retryIn(failures: number): number {
  return [1, 3, 10, 30, 60][Math.min(Math.max(failures, 1), 5) - 1] * MIN;
}

export function isStale(lastGood: number | null, failures: number, now: number): boolean {
  return failures > 0 || lastGood === null || now - lastGood > STALE_AFTER;
}

/** "tomorrow": the next morning, at eight. Never just "until the app restarts", which can be weeks. */
export function tomorrow(now: Date): Date {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(8, 0, 0, 0);
  return d;
}

export interface Later {
  version: string;
  until: number;
}

/** Putting it off counts for that version only, and only until then. */
export function isLater(l: Later | null, next: string | undefined, now: number): boolean {
  return !!l && l.version === next && now < l.until;
}

/** Something a person can act on now. A download still running isn't: it says so when it's ready. */
export function isOffer(u: Pick<UpdateState, 'phase' | 'next' | 'later'> | null): boolean {
  return !!u?.next && !u.later && (u.phase === 'ready' || u.phase === 'available');
}
