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
 *
 * Wakes on the next due (or pause end) instead of polling every 5s — idle CPU stays
 * near zero, and notes still land on time.
 */
export function startScheduler(state: AppState) {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const clear = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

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

  const arm = () => {
    clear();
    const now = Date.now();
    if (isPaused(state, new Date(now))) {
      const until = state.settings.pausedUntil ? +new Date(state.settings.pausedUntil) : now + 60_000;
      timer = setTimeout(run, Math.min(Math.max(until - now, 250), 60_000));
      return;
    }
    let soonest = Infinity;
    for (const n of state.notes) {
      if (n.state !== 'waiting' || !n.dueAt) continue;
      const t = +new Date(n.dueAt);
      if (t < soonest) soonest = t;
    }
    if (!Number.isFinite(soonest)) return;
    // Cap so a long wait still re-checks; fire immediately if already due.
    const delay = Math.min(Math.max(soonest - now, 0), 60_000);
    timer = setTimeout(run, delay);
  };

  const run = () => {
    rollMissed();
    tick();
    arm();
  };

  rollMissed();
  tick();
  arm();
  state.onChange(arm);
  powerMonitor.on('resume', run);
  powerMonitor.on('unlock-screen', run);
  return () => {
    clear();
  };
}
