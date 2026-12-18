import type { Note, Repeat, Settings } from './types';

const MIN = 60_000;

function minutesOfDay(d: Date): number {
  return d.getHours() * 60 + d.getMinutes();
}

function atMinutes(d: Date, mins: number): Date {
  const x = new Date(d);
  x.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
  return x;
}

export function isWorkTime(d: Date, s: Pick<Settings, 'workingDays' | 'workStartMin' | 'workEndMin'>): boolean {
  const m = minutesOfDay(d);
  return s.workingDays.includes(d.getDay()) && m >= s.workStartMin && m < s.workEndMin;
}

/** First moment at or after `d` that is inside working hours. */
export function nextWorkStart(d: Date, s: Pick<Settings, 'workingDays' | 'workStartMin' | 'workEndMin'>): Date {
  if (isWorkTime(d, s)) return d;
  if (s.workingDays.length === 0) return d;
  for (let i = 0; i < 8; i++) {
    const day = new Date(d);
    day.setDate(d.getDate() + i);
    if (!s.workingDays.includes(day.getDay())) continue;
    const start = atMinutes(day, s.workStartMin);
    if (i === 0 && minutesOfDay(d) >= s.workEndMin) continue;
    return start > d ? start : d;
  }
  return d;
}

export function isQuietTime(d: Date, s: Pick<Settings, 'quietStartMin' | 'quietEndMin'>): boolean {
  const m = minutesOfDay(d);
  return s.quietStartMin > s.quietEndMin
    ? m >= s.quietStartMin || m < s.quietEndMin
    : m >= s.quietStartMin && m < s.quietEndMin;
}

/** Next time a repeating note should land after `after`. Null for one-off notes. */
export function nextOccurrence(
  repeat: Repeat,
  anchor: Date,
  after: Date,
  s: Settings,
  workOnly: boolean,
): Date | null {
  if (repeat.kind === 'none') return null;

  if (repeat.kind === 'interval') {
    let t = new Date(after.getTime() + repeat.minutes * MIN);
    if (workOnly) {
      const start = nextWorkStart(t, s);
      // starting a new work block: first nudge comes one interval in, not at the bell
      if (start.getTime() !== t.getTime()) t = new Date(start.getTime() + Math.min(repeat.minutes, 60) * MIN);
    } else if (isQuietTime(t, s)) {
      // quiet hours belong to nobody: it waits for the morning
      const morning = atMinutes(t, s.quietEndMin);
      if (morning < t) morning.setDate(morning.getDate() + 1);
      t = new Date(morning.getTime() + Math.min(repeat.minutes, 60) * MIN);
    }
    return t;
  }

  const mins = minutesOfDay(anchor);
  for (let i = 0; i < 15; i++) {
    const day = new Date(after);
    day.setDate(after.getDate() + i);
    const cand = atMinutes(day, mins);
    if (cand <= after) continue;
    const dow = cand.getDay();
    if (repeat.kind === 'daily') return cand;
    if (repeat.kind === 'workdays' && s.workingDays.includes(dow)) return cand;
    if (repeat.kind === 'weekly' && repeat.days.includes(dow)) return cand;
  }
  return null;
}

/** Repeating notes missed while the PC was off skip ahead instead of flooding. */
export function catchUp(note: Note, now: Date, s: Settings): Date | null {
  if (!note.dueAt || note.repeat.kind === 'none') return note.dueAt ? new Date(note.dueAt) : null;
  const due = new Date(note.dueAt);
  if (now.getTime() - due.getTime() < 15 * MIN) return due;
  return nextOccurrence(note.repeat, due, now, s, note.workOnly);
}

export function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Consecutive days (ending today or yesterday) a repeating note was done. */
export function streak(doneDays: string[], now: Date): number {
  const set = new Set(doneDays);
  const d = new Date(now);
  if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (set.has(dayKey(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
