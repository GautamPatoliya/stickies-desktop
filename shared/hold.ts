import { isQuietTime } from './recur';
import type { Settings } from './types';

/**
 * Why notes are holding back right now, strongest first.
 * presenting: hide completely (screen share, full-screen app, or paused from the tray).
 * focus / quiet: wait as a small tab at the screen edge.
 */
export type HoldReason = 'presenting' | 'focus' | 'quiet';

export interface PresenceSignals {
  /** Full-screen app or a detected screen share. */
  presenting: boolean;
  /** macOS Focus / Do Not Disturb. */
  focus: boolean;
}

export function holdFor(
  now: Date,
  s: Pick<Settings, 'pausedUntil' | 'quietStartMin' | 'quietEndMin'>,
  sig: PresenceSignals,
): HoldReason | null {
  if (sig.presenting || (!!s.pausedUntil && new Date(s.pausedUntil) > now)) return 'presenting';
  if (sig.focus) return 'focus';
  if (isQuietTime(now, s)) return 'quiet';
  return null;
}
