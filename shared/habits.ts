import { dayKey, streak } from './recur';
import type { Note, Repeat } from './types';

const DAY = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** "every 2h · work hours", "work days", "daily", "mon, thu". */
export function describeRepeat(repeat: Repeat, workOnly: boolean): string {
  if (repeat.kind === 'interval') {
    const m = repeat.minutes;
    const every = m % 60 === 0 ? `every ${m / 60}h` : m > 60 ? `every ${Math.floor(m / 60)}h ${m % 60}m` : `every ${m} min`;
    return workOnly ? `${every} · work hours` : every;
  }
  if (repeat.kind === 'daily') return 'daily';
  if (repeat.kind === 'workdays') return 'work days';
  if (repeat.kind === 'weekly') return repeat.days.map((d) => DAY[d]).join(', ');
  return 'once';
}

export interface WeekDay {
  key: string;
  /** one-letter weekday */
  label: string;
  done: boolean;
  today: boolean;
}

/** The last 7 days, oldest first, for the stamp row. */
export function lastWeek(doneDays: string[], now: Date): WeekDay[] {
  const set = new Set(doneDays);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - (6 - i));
    const key = dayKey(d);
    return { key, label: DAY[d.getDay()][0], done: set.has(key), today: i === 6 };
  });
}

/** One quiet line under a habit. Never guilt: a broken streak is just a fresh start. */
export function habitLine(note: Pick<Note, 'doneDays'>, now: Date): string {
  const s = streak(note.doneDays, now);
  const doneToday = note.doneDays.includes(dayKey(now));
  if (s >= 2) return doneToday ? `${s} days in a row` : `${s} days in a row, today's still open`;
  if (doneToday) return 'done today';
  if (note.doneDays.length > 0) return 'fresh start today';
  return 'first one today';
}
