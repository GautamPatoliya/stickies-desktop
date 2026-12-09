import { powerMonitor } from 'electron';
import { catchUp } from '../shared/recur';
import type { AppState } from './state';

function isPaused(state: AppState, now: Date) {
  const p = state.settings.pausedUntil;
  return !!p && new Date(p) > now;
}

/**
 * Moves notes from waiting → due when their time comes.
 * Repeating notes missed while the PC slept skip ahead (no flood);
 * one-off notes that were missed still land, together, as one pile.
 */
export function startScheduler(state: AppState) {
  const rollMissed = () => {
    const now = new Date();
    let changed = false;
    const next = state.notes.map((n) => {
      if (n.state !== 'waiting' || !n.dueAt || n.repeat.kind === 'none') return n;
      const due = catchUp(n, now, state.settings);
      if (due && due.toISOString() !== n.dueAt) {
        changed = true;
        return { ...n, dueAt: due.toISOString() };
      }
      return n;
    });
    if (changed) state.setNotes(() => next);
  };

  const tick = () => {
    const now = new Date();
    if (isPaused(state, now)) return;
    const ready = state.notes.filter((n) => n.state === 'waiting' && n.dueAt && new Date(n.dueAt) <= now);
    if (ready.length === 0) return;
    const ids = new Set(ready.map((n) => n.id));
    state.setNotes((list) => list.map((n) => (ids.has(n.id) ? { ...n, state: 'due' } : n)));
  };

  rollMissed();
  tick();
  const timer = setInterval(tick, 5_000);
  powerMonitor.on('resume', () => {
    rollMissed();
    tick();
  });
  powerMonitor.on('unlock-screen', tick);
  return () => clearInterval(timer);
}
