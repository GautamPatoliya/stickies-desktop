import { normalizeItems, safeLink, trimNote } from './extras';
import { randomLook } from './look';
import { guessColor } from './parse';
import { dayKey } from './recur';
import { nextFor } from './sense';
import { DEFAULT_SETTINGS, type Note, type NoteDraft, type Settings } from './types';

export function newId(): string {
  return `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createNote(draft: NoteDraft, s: Settings, now = new Date()): Note {
  return {
    id: newId(),
    text: trimNote(draft.text),
    dueAt: draft.dueAt,
    repeat: draft.repeat,
    // habits live in the whole day, quiet hours aside, unless work hours were asked for
    workOnly: draft.workOnly ?? false,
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
    doneLog: [],
    pin: null,
  };
}

// about a year of days, and a good few months of every-two-hours
const MAX_DAYS = 400;
const MAX_LOG = 2000;

/** Done: one-off notes get crumpled; repeating notes roll to their next time. */
export function completeNote(n: Note, s: Settings, now = new Date()): Note {
  const doneDays = [...n.doneDays.filter((d) => d !== dayKey(now)), dayKey(now)].slice(-MAX_DAYS);
  if (n.repeat.kind !== 'none') {
    // a repeating checklist starts fresh each time
    const doneLog = [...(n.doneLog ?? []), Math.floor(now.getTime() / 60_000)].slice(-MAX_LOG);
    const next = nextFor({ ...n, doneDays, doneLog }, now, s);
    const items = n.items?.map((i) => ({ ...i, done: false }));
    return { ...n, state: 'waiting', dueAt: next ? next.toISOString() : null, snoozeCount: 0, doneDays, doneLog, pin: null, ...(items ? { items } : {}) };
  }
  return { ...n, state: 'done', doneAt: now.toISOString(), doneDays, pin: null };
}

export function snoozeNote(n: Note, minutes: number, now = new Date()): Note {
  return {
    ...n,
    state: 'waiting',
    dueAt: new Date(now.getTime() + minutes * 60_000).toISOString(),
    snoozeCount: n.snoozeCount + 1,
    ...putOff(n, now),
    pin: null,
  };
}

/** A habit put off is a hint about the time of day; a one-off note put off is just a note put off. */
function putOff(n: Note, now: Date): Partial<Note> {
  return n.repeat.kind === 'interval' ? { snoozeLog: [...(n.snoozeLog ?? []), Math.floor(now.getTime() / 60_000)].slice(-400) } : {};
}

export function snoozeUntil(n: Note, at: Date, now = new Date()): Note {
  return { ...n, state: 'waiting', dueAt: at.toISOString(), snoozeCount: n.snoozeCount + 1, ...putOff(n, now), pin: null };
}

/** Takes back the latest "done" of today, for a slip of the finger. The next time stays as it is. */
export function undoLast(n: Note, now = new Date()): Note {
  const log = n.doneLog ?? [];
  const today = dayKey(now);
  const isToday = (m: number | undefined) => m !== undefined && dayKey(new Date(m * 60_000)) === today;
  if (!isToday(log.at(-1))) return n;
  const doneLog = log.slice(0, -1);
  return { ...n, doneLog, doneDays: isToday(doneLog.at(-1)) ? n.doneDays : n.doneDays.filter((d) => d !== today) };
}

/** Stopping a habit keeps what was done: it's crumpled, so looking back still shows those days. */
export function stopHabit(n: Note, now = new Date()): Note {
  return { ...n, state: 'done', doneAt: now.toISOString(), pin: null };
}

export function restoreNote(n: Note, s: Settings, now = new Date()): Note {
  const due = n.dueAt && new Date(n.dueAt) > now ? new Date(n.dueAt) : nextFor(n, now, s);
  return { ...n, state: 'waiting', doneAt: null, dueAt: due?.toISOString() ?? null };
}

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
