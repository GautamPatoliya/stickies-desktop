import { randomLook } from './look';
import { guessColor } from './parse';
import { dayKey, isWorkTime, nextOccurrence } from './recur';
import type { Note, NoteDraft, Settings } from './types';

export function newId(): string {
  return `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createNote(draft: NoteDraft, s: Settings, now = new Date()): Note {
  return {
    id: newId(),
    text: draft.text.trim(),
    dueAt: draft.dueAt,
    repeat: draft.repeat,
    // habits made during work hours follow work hours; ones made in the evening are personal
    workOnly: draft.workOnly ?? (draft.repeat.kind === 'interval' && isWorkTime(now, s)),
    paper: draft.paper ?? s.defaultPaper,
    color: draft.color ?? guessColor(draft.text),
    look: draft.look ?? randomLook(),
    state: 'waiting',
    snoozeCount: 0,
    createdAt: now.toISOString(),
    doneAt: null,
    doneDays: [],
    pin: null,
  };
}

/** Done: one-off notes get crumpled; repeating notes roll to their next time. */
export function completeNote(n: Note, s: Settings, now = new Date()): Note {
  const doneDays = [...n.doneDays.filter((d) => d !== dayKey(now)), dayKey(now)].slice(-120);
  if (n.repeat.kind !== 'none') {
    const anchor = n.dueAt ? new Date(n.dueAt) : now;
    const next = nextOccurrence(n.repeat, anchor, now, s, n.workOnly);
    return { ...n, state: 'waiting', dueAt: next ? next.toISOString() : null, snoozeCount: 0, doneDays, pin: null };
  }
  return { ...n, state: 'done', doneAt: now.toISOString(), doneDays, pin: null };
}

export function snoozeNote(n: Note, minutes: number, now = new Date()): Note {
  return {
    ...n,
    state: 'waiting',
    dueAt: new Date(now.getTime() + minutes * 60_000).toISOString(),
    snoozeCount: n.snoozeCount + 1,
    pin: null,
  };
}

export function snoozeUntil(n: Note, at: Date): Note {
  return { ...n, state: 'waiting', dueAt: at.toISOString(), snoozeCount: n.snoozeCount + 1, pin: null };
}

export function restoreNote(n: Note, now = new Date()): Note {
  const due = n.dueAt && new Date(n.dueAt) > now ? n.dueAt : null;
  return { ...n, state: 'waiting', doneAt: null, dueAt: due };
}

/** Snooze presets shown on the desktop note. */
export function snoozePresets(now = new Date()): { label: string; at: Date }[] {
  const evening = new Date(now);
  evening.setHours(20, 0, 0, 0);
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  const list = [
    { label: 'in 15 min', at: new Date(now.getTime() + 15 * 60_000) },
    { label: 'in 1 hour', at: new Date(now.getTime() + 60 * 60_000) },
  ];
  if (evening.getTime() - now.getTime() > 90 * 60_000) list.push({ label: 'this evening', at: evening });
  list.push({ label: 'tomorrow', at: tomorrow });
  return list;
}
