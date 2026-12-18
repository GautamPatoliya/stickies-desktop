import type { Repeat } from './types';

/**
 * What the time picker edits: a day, a time of day, and how it repeats.
 * Kept as parts (not one Date) so "tomorrow" + "9:30 pm" can be picked in any order.
 */
export interface When {
  /** Midnight of the chosen day; null = "the next time this time comes round". */
  day: Date | null;
  /** Minutes after midnight; null = no time picked yet. */
  minutes: number | null;
  repeat: Repeat;
  /** Interval habits only: stay quiet outside work hours. */
  workOnly: boolean;
}

export const EMPTY_WHEN: When = { day: null, minutes: null, repeat: { kind: 'none' }, workOnly: false };

export function midnight(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function whenFromDate(due: Date | null, repeat: Repeat, workOnly = false): When {
  if (!due) return { ...EMPTY_WHEN, repeat, workOnly };
  return { day: midnight(due), minutes: due.getHours() * 60 + due.getMinutes(), repeat, workOnly };
}

/** True when a one-off time on a picked day is already behind us. */
export function isPast(w: When, now: Date): boolean {
  if (w.minutes === null || w.repeat.kind !== 'none') return false;
  const day = w.day ?? midnight(now);
  return +day + w.minutes * 60_000 <= +now;
}

/**
 * The first moment the note should land.
 * - no day + a time: today if still ahead, otherwise tomorrow
 * - a day + no time: 9:00 am that day
 * - an interval with no time: one interval from now
 * - a picked day + time in the past (one-off): kept as is; the UI warns before it's used
 */
export function dueFrom(w: When, now: Date): Date | null {
  if (w.repeat.kind === 'interval' && w.minutes === null && !w.day) return new Date(+now + w.repeat.minutes * 60_000);
  if (w.minutes === null && !w.day) return null;
  const minutes = w.minutes ?? 9 * 60;
  let day = w.day ?? midnight(now);
  if (!w.day && +day + minutes * 60_000 <= +now) day = addDays(day, 1);
  // weekly with no picked day: the first chosen weekday that's still ahead
  if (!w.day && w.repeat.kind === 'weekly' && w.repeat.days.length) {
    for (let i = 0; i < 8 && !w.repeat.days.includes(day.getDay()); i++) day = addDays(day, 1);
  }
  const d = new Date(day);
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return d;
}

export function fmtMinutes(m: number): string {
  const h = Math.floor(m / 60) % 24;
  const mm = String(m % 60).padStart(2, '0');
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mm} ${h < 12 ? 'am' : 'pm'}`;
}

const DAY = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export function dayLabel(day: Date, now: Date): string {
  const diff = Math.round((+midnight(day) - +midnight(now)) / 86_400_000);
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  if (diff > 1 && diff < 7) return DAY[day.getDay()];
  return day.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).toLowerCase();
}

export function repeatLabel(r: Repeat, workOnly: boolean): string {
  switch (r.kind) {
    case 'none':
      return '';
    case 'daily':
      return 'every day';
    case 'workdays':
      return 'every work day';
    case 'weekly':
      return r.days.length === 0 ? 'weekly' : `every ${[...r.days].sort().map((d) => DAY[d].slice(0, 3)).join(', ')}`;
    case 'interval': {
      const m = r.minutes;
      const every = m % 60 === 0 ? `every ${m / 60 === 1 ? 'hour' : `${m / 60} hours`}` : `every ${m} min`;
      return workOnly ? `${every}, in work hours` : every;
    }
  }
}

/** "tomorrow at 9:00 am", "every 2 hours, in work hours", "today at 5:30 pm · every day". */
export function describe(w: When, now: Date): string {
  const due = dueFrom(w, now);
  const rep = repeatLabel(w.repeat, w.workOnly);
  if (w.repeat.kind === 'interval' && w.minutes === null && !w.day) return rep;
  if (!due) return rep || 'no time yet';
  const at = `${dayLabel(due, now)} at ${fmtMinutes(due.getHours() * 60 + due.getMinutes())}`;
  return rep ? `${at} · ${rep}` : at;
}

/** A time someone types: "4:30", "430pm", "16:30", "9". Without am/pm, office hours decide (1–6 is afternoon). */
export function parseClock(text: string): number | null {
  const m = text.trim().toLowerCase().replace(/\s+/g, '').match(/^(\d{1,2})(?:[:.]?(\d{2}))?(a|p|am|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (min > 59 || h > 23) return null;
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (m[3][0] === 'p' ? 12 : 0);
  } else if (h >= 1 && h <= 6 && m[1].length === 1) h += 12;
  return h * 60 + min;
}
