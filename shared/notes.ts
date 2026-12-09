import { normalizeItems, safeLink } from './extras';
import { randomLook } from './look';
import { guessColor } from './parse';
import { dayKey, isWorkTime, nextOccurrence } from './recur';
import { DEFAULT_SETTINGS, type Note, type NoteDraft, type Settings } from './types';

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
    ...(draft.sticker ? { sticker: draft.sticker } : {}),
    ...(safeLink(draft.link) ? { link: safeLink(draft.link) } : {}),
    ...(draft.items?.length ? { items: normalizeItems(draft.items) } : {}),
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
    // a repeating checklist starts fresh each time
    const items = n.items?.map((i) => ({ ...i, done: false }));
    return { ...n, state: 'waiting', dueAt: next ? next.toISOString() : null, snoozeCount: 0, doneDays, pin: null, ...(items ? { items } : {}) };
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
/**
 * Snooze choices that fit an office day: a short break, an hour, after lunch,
 * before you leave, tomorrow morning. Only the ones still ahead today are offered.
 */
export function snoozePresets(now = new Date(), work: { workStartMin: number; workEndMin: number } = DEFAULT_SETTINGS): { label: string; at: Date }[] {
  const at = (d: Date, min: number) => {
    const x = new Date(d);
    x.setHours(Math.floor(min / 60), min % 60, 0, 0);
    return x;
  };
  const mins = now.getHours() * 60 + now.getMinutes();
  const list = [
    { label: 'in 15 min', at: new Date(now.getTime() + 15 * 60_000) },
    { label: 'in an hour', at: new Date(now.getTime() + 60 * 60_000) },
  ];
  if (mins < 13 * 60 + 15) list.push({ label: 'after lunch', at: at(now, 14 * 60) });
  const leave = work.workEndMin - 30;
  if (leave - mins > 90) list.push({ label: 'before you leave', at: at(now, leave) });
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  list.push({ label: 'tomorrow morning', at: at(tomorrow, work.workStartMin + 30) });
  return list.slice(0, 4);
}
