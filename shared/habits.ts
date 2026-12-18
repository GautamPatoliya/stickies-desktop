import { dayKey } from './recur';
import type { Note, Repeat } from './types';

const DAY = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** "every 2h · work hours", "work days", "daily", "mon, thu". */
export function describeRepeat(repeat: Repeat, workOnly: boolean, about = false): string {
  if (repeat.kind === 'interval') {
    const m = repeat.minutes;
    const gap = m % 60 === 0 ? `${m / 60}h` : m > 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`;
    const every = about ? `about every ${gap}` : `every ${gap}`;
    return workOnly ? `${every} · work hours` : every;
  }
  if (repeat.kind === 'daily') return 'daily';
  if (repeat.kind === 'workdays') return 'work days';
  if (repeat.kind === 'weekly') return repeat.days.map((d) => DAY[d]).join(', ');
  return 'once';
}

type Done = Pick<Note, 'doneDays' | 'doneLog'>;

/** Water, stretch, eye breaks: they come round many times a day. Lunch or a stand-up comes once. */
export const isManyTimes = (n: Pick<Note, 'repeat'>) => n.repeat.kind === 'interval';

/** The times a habit was done on a day, oldest first. */
export function timesOn(n: Done, day: string): Date[] {
  return (n.doneLog ?? []).map((m) => new Date(m * 60_000)).filter((d) => dayKey(d) === day);
}

/** How many times on a day. Days from before times were kept count as one. */
export function countOn(n: Done, day: string): number {
  return timesOn(n, day).length || (n.doneDays.includes(day) ? 1 : 0);
}

export interface WeekDay {
  key: string;
  /** one-letter weekday */
  label: string;
  count: number;
  today: boolean;
  /** a day this habit doesn't come round (a weekend for a work-day habit) */
  off: boolean;
}

/** The last 7 days, oldest first. */
export function lastWeek(n: Done & Pick<Note, 'repeat' | 'workOnly'>, now: Date, workingDays: number[]): WeekDay[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - (6 - i));
    const key = dayKey(d);
    const dow = d.getDay();
    const off =
      n.repeat.kind === 'weekly' ? !n.repeat.days.includes(dow) : n.repeat.kind === 'workdays' || (n.repeat.kind === 'interval' && n.workOnly) ? !workingDays.includes(dow) : false;
    return { key, label: DAY[dow][0], count: countOn(n, key), today: i === 6, off };
  });
}

const clock = (d: Date) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase();

/** One quiet line under a habit: where today stands (`goal` comes from goalToday). Never a score, never guilt. */
export function habitLine(n: Note, now: Date, goal: number): string {
  const key = dayKey(now);
  const count = countOn(n, key);
  const last = timesOn(n, key).at(-1);
  if (!isManyTimes(n)) return count ? (last ? `done at ${clock(last)}` : 'done today') : '';
  if (!count) return 'none yet today';
  if (count >= goal) return "that's today covered";
  // dozens a day is background, not a target
  if (goal > 10) return '';
  return `${goal - count} more would be a good day`;
}
