import { countOn, isManyTimes, timesOn } from './habits';
import { firstLine } from './lines';
import { dayKey, nextOccurrence } from './recur';
import type { Note, Settings } from './types';

/**
 * What Stickies picks up about a person from what they tick off and what they push away.
 * Everything here is worked out on the spot from the notes themselves: nothing extra is stored or sent.
 * A time someone chose for a note is never moved; only habits that come round all day drift.
 */

const MIN = 60_000;
const DAY = 86_400_000;
/** how far back counts as "lately" */
const LATELY = 28;

type Hours = Pick<Settings, 'workStartMin' | 'workEndMin' | 'quietStartMin' | 'quietEndMin'>;
type Sense = Hours & Pick<Settings, 'workingDays'> & Partial<Pick<Settings, 'learn' | 'learnFrom'>>;
type Habit = Pick<Note, 'repeat' | 'workOnly' | 'doneLog' | 'doneDays' | 'snoozeLog' | 'createdAt'>;

const learns = (s: Sense) => s.learn !== false;
const minsOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const toDate = (m: number) => new Date(m * MIN);

/** A log's entries from the last four weeks, and not from before "start over". */
function lately(log: number[] | undefined, now: Date, s: Sense): number[] {
  const from = Math.max((+now - LATELY * DAY) / MIN, s.learnFrom ?? 0);
  return (log ?? []).filter((m) => m >= from && m * MIN <= +now);
}

/** The part of the day a habit lives in: from the end of quiet hours to their start, or work hours if asked. `to` may pass midnight. */
export function dayWindow(n: Pick<Note, 'workOnly'>, s: Hours): { from: number; to: number } {
  const [from, end] = n.workOnly ? [s.workStartMin, s.workEndMin] : [s.quietEndMin, s.quietStartMin];
  return { from, to: end > from ? end : end + 1440 };
}

/** How much of the window is behind us, in minutes. */
function spent(now: Date, w: { from: number; to: number }): number {
  const m = minsOf(now);
  const at = m < w.from && m + 1440 < w.to ? m + 1440 : m;
  return Math.min(Math.max(at - w.from, 0), w.to - w.from);
}

/** Times a day this person really does it, newer days counting more. Work days and days off are told apart once there's enough of either. */
export function usualPerDay(n: Habit, now: Date, s: Sense): number | null {
  const today = dayKey(now);
  const byDay = new Map<string, { d: Date; c: number }>();
  for (const m of lately(n.doneLog, now, s)) {
    const d = toDate(m);
    const k = dayKey(d);
    if (k === today) continue;
    const e = byDay.get(k);
    if (e) e.c++;
    else byDay.set(k, { d, c: 1 });
  }
  const all = [...byDay.values()];
  const works = (d: Date) => s.workingDays.includes(d.getDay());
  const alike = all.filter((e) => works(e.d) === works(now));
  const days = alike.length >= 3 ? alike : all;
  if (days.length < 3) return null;
  let sum = 0;
  let weight = 0;
  for (const e of days) {
    const w = 0.92 ** ((+now - +e.d) / DAY);
    sum += e.c * w;
    weight += w;
  }
  return sum / weight;
}

/** How many times the day has room for, before anything is known about the person. */
export function roomFor(n: Habit, s: Hours): number {
  if (n.repeat.kind !== 'interval') return 1;
  const w = dayWindow(n, s);
  return Math.max(1, Math.floor((w.to - w.from) / n.repeat.minutes));
}

/**
 * Today's number for a habit that comes round all day.
 * It starts from the hours between quiet and quiet, leans to what this person really does (plus one small step),
 * and as the day runs out it lets go of what no longer fits, so nobody ends a day looking at empty glasses.
 */
export function goalToday(n: Habit, now: Date, s: Sense): number {
  if (n.repeat.kind !== 'interval') return 1;
  const gap = n.repeat.minutes;
  const w = dayWindow(n, s);
  const count = countOn(n, dayKey(now));
  let want = roomFor(n, s);
  const born = new Date(n.createdAt);
  const usual = learns(s) ? usualPerDay(n, now, s) : null;
  if (usual !== null) want = usual < want ? Math.min(want, Math.round(usual + 0.6)) : Math.round(usual);
  else if (dayKey(born) === dayKey(now)) want = Math.max(1, Math.floor((w.to - w.from - spent(born, w)) / gap));
  const left = w.to - w.from - spent(now, w);
  const fits = Math.floor(left / Math.max(10, gap / 2));
  return Math.max(1, count, Math.min(want, count + fits));
}

/** Near this time of day, does this person tick it off or push it away? 0.5 = no idea yet. */
function welcomeAt(min: number, yes: number[], no: number[]): number {
  const near = (log: number[]) =>
    log.reduce((a, m) => {
      const d = Math.abs(minsOf(toDate(m)) - min);
      return a + Math.max(0, 1 - Math.min(d, 1440 - d) / 30);
    }, 0);
  const y = near(yes);
  return (y + 1) / (y + near(no) * 1.6 + 2);
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

/** The time of day the first one usually happens, if there's a pattern. */
function firstOfDay(n: Habit, now: Date, s: Sense): number | null {
  const first = new Map<string, number>();
  for (const m of lately(n.doneLog, now, s)) {
    const d = toDate(m);
    if (dayKey(d) === dayKey(now)) continue;
    if (!first.has(dayKey(d))) first.set(dayKey(d), minsOf(d));
  }
  return first.size >= 3 ? median([...first.values()]) : null;
}

/**
 * When a repeating note should come back. Fixed times stay fixed. A habit that comes round all day spreads what's left
 * over the hours that are left, then settles on a moment nearby when this person tends to say yes.
 */
export function nextFor(n: Note, now: Date, s: Settings): Date | null {
  const anchor = n.dueAt ? new Date(n.dueAt) : now;
  const plain = nextOccurrence(n.repeat, anchor, now, s, n.workOnly);
  if (n.repeat.kind !== 'interval' || !learns(s) || !plain) return plain;
  const gap = n.repeat.minutes;
  const w = dayWindow(n, s);
  const left = w.to - w.from - spent(now, w);
  const todo = goalToday(n, now, s) - countOn(n, dayKey(now));
  const pace = Math.min(gap * 1.5, Math.max(gap * 0.6, todo > 0 ? left / (todo + 0.5) : gap * 1.5));

  // not today any more: the morning, near the time the first one usually happens
  const m = minsOf(now);
  const awake = (m >= w.from && m < w.to) || m + 1440 < w.to;
  if (!awake || dayKey(plain) !== dayKey(now) || pace >= left) {
    const day = !awake || dayKey(plain) !== dayKey(now) ? plain : nextOccurrence(n.repeat, anchor, new Date(+now + left * MIN), s, n.workOnly);
    const usual = firstOfDay(n, now, s);
    if (!day || usual === null) return day;
    const at = new Date(day);
    at.setHours(0, Math.min(Math.max(usual, w.from + 5), w.from + 240), 0, 0);
    return at > now ? at : day;
  }

  const yes = lately(n.doneLog, now, s);
  const no = lately(n.snoozeLog, now, s);
  let best = pace;
  if (yes.length + no.length >= 8) {
    let top = -Infinity;
    for (let off = -0.25; off <= 0.2501; off += 0.05) {
      const t = pace * (1 + off);
      if (t >= left) continue;
      const score = welcomeAt(minsOf(new Date(+now + t * MIN)), yes, no) - Math.abs(off) * 0.4;
      if (score > top + 1e-9) {
        top = score;
        best = t;
      }
    }
  }
  return new Date(+now + Math.max(5, Math.round(best)) * MIN);
}

/** Once per install: habits that come round all day move from work hours to the whole day, quiet hours aside. */
export function toWholeDay(notes: Note[], s: Settings, now = new Date()): Note[] {
  return notes.map((n) => {
    if (n.repeat.kind !== 'interval' || !n.workOnly) return n;
    const free = { ...n, workOnly: false };
    if (n.state !== 'waiting' || !n.dueAt) return free;
    const next = nextFor(free, now, s);
    return next && +next < +new Date(n.dueAt) ? { ...free, dueAt: next.toISOString() } : free;
  });
}

/* ---------------- the day as a whole ---------------- */

/** Every moment something was ticked off lately. Habits that come round all day are left out: they'd drown the rest. */
function finished(notes: Note[], now: Date, s: Sense): Date[] {
  const from = Math.max(+now - LATELY * DAY, (s.learnFrom ?? 0) * MIN);
  return notes
    .filter((n) => !isManyTimes(n))
    .flatMap((n) => (n.repeat.kind === 'none' ? (n.state === 'done' && n.doneAt ? [new Date(n.doneAt)] : []) : (n.doneLog ?? []).map(toDate)))
    .filter((d) => +d >= from && d <= now);
}

/** How busy each half hour of the day usually is, 0 to 1. Null until there's enough to draw. */
export function rhythm(notes: Note[], now: Date, s: Sense): number[] | null {
  if (!learns(s)) return null;
  const at = finished(notes, now, s);
  if (at.length < 8) return null;
  const bins = Array.from({ length: 48 }, (_, i) =>
    at.reduce((a, d) => {
      const off = (minsOf(d) - (i * 30 + 15)) / 45;
      return a + Math.exp(-off * off);
    }, 0),
  );
  const top = Math.max(...bins);
  return bins.map((b) => b / top);
}

/** True in the stretch of the day when this person usually gets the most done. */
export function inStride(notes: Note[], now: Date, s: Sense): boolean {
  const r = rhythm(notes, now, s);
  return !!r && r[Math.floor(minsOf(now) / 30)] > 0.85;
}

/** Things finished on a day like this one, on average; null until three of them have gone by. */
export function usualDone(notes: Note[], now: Date, s: Sense): number | null {
  if (!learns(s)) return null;
  const days = new Map<string, number>();
  for (const d of finished(notes, now, s)) if (dayKey(d) !== dayKey(now)) days.set(dayKey(d), (days.get(dayKey(d)) ?? 0) + 1);
  return days.size < 3 ? null : [...days.values()].reduce((a, b) => a + b, 0) / days.size;
}

/* ---------------- what comes next ---------------- */

export interface Hunch {
  /** the same words always give the same key, so "not this time" can be remembered */
  key: string;
  /** the latest note like this: its paper, colour and words are used again */
  note: Note;
  /** its usual time today, if that's still ahead */
  at: Date | null;
  why: string;
}

const WEEKDAY = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const keyOf = (n: Note) => firstLine(n.text).toLowerCase().replace(/[\d\W_]+/g, ' ').trim();

/** A note someone keeps writing by hand, on the day they'd write it again. The strongest one, or nothing. */
export function hunch(notes: Note[], now: Date, s: Sense, skip: (key: string) => boolean = () => false): Hunch | null {
  if (!learns(s)) return null;
  const from = Math.max(+now - 42 * DAY, (s.learnFrom ?? 0) * MIN);
  const open = new Set(notes.filter((n) => n.state !== 'done' || n.repeat.kind !== 'none').map(keyOf));
  const groups = new Map<string, Note[]>();
  for (const n of notes) {
    if (n.repeat.kind !== 'none' || n.state !== 'done' || !n.doneAt || +new Date(n.doneAt) < from) continue;
    const k = keyOf(n);
    if (k.length < 4 || open.has(k) || skip(k)) continue;
    groups.set(k, [...(groups.get(k) ?? []), n]);
  }
  let best: (Hunch & { score: number }) | null = null;
  for (const [key, list] of groups) {
    const days = new Map(list.map((n) => [dayKey(new Date(n.doneAt!)), new Date(n.doneAt!)]));
    if (days.has(dayKey(now))) continue;
    const dates = [...days.values()];
    const same = dates.filter((d) => d.getDay() === now.getDay()).length;
    const recent = dates.filter((d) => +now - +d < 7.5 * DAY).length;
    const weekly = same >= 2 && same / dates.length >= 0.6;
    const often = recent >= 3 && s.workingDays.includes(now.getDay());
    if (!weekly && !often) continue;
    const score = weekly ? same * 2 : recent;
    if (best && best.score >= score) continue;
    const note = list.reduce((a, b) => (a.doneAt! > b.doneAt! ? a : b));
    const at = new Date(now);
    at.setHours(0, Math.round(median(list.map((n) => minsOf(new Date(n.dueAt ?? n.doneAt!)))) / 5) * 5, 0, 0);
    best = { key, note, at: +at > +now + 5 * MIN ? at : null, why: weekly ? `you write this one on ${WEEKDAY[now.getDay()]}s` : 'you write this one most days', score };
  }
  return best;
}

const hourName = (min: number) => `${Math.floor(min / 60) % 12 || 12} ${Math.floor(min / 60) % 24 < 12 ? 'am' : 'pm'}`;
const quote = (n: Note) => {
  const t = firstLine(n.text);
  return `“${t.length > 28 ? `${t.slice(0, 27).trimEnd()}…` : t}”`;
};

/** What it has noticed, in plain words. True things only, and only once they've happened enough to be true. */
export function noticed(notes: Note[], now: Date, s: Sense): string[] {
  if (!learns(s)) return [];
  const out: string[] = [];
  const r = rhythm(notes, now, s);
  if (r) out.push(`you get the most done around ${hourName(r.indexOf(Math.max(...r)) * 30 + 15)}`);
  const done = finished(notes, now, s);
  if (done.length >= 12 && +now - +done.reduce((a, b) => (a < b ? a : b)) > 13 * DAY) {
    const by = Array(7).fill(0) as number[];
    done.forEach((d) => by[d.getDay()]++);
    const top = Math.max(...by);
    if (top >= (done.length / by.filter(Boolean).length) * 1.4) out.push(`${WEEKDAY[by.indexOf(top)]}s are your big day`);
  }
  for (const n of notes) {
    if (n.state === 'done' || !isManyTimes(n)) continue;
    const usual = usualPerDay(n, now, s);
    const first = firstOfDay(n, now, s);
    if (usual !== null) out.push(`${quote(n)} happens about ${Math.max(1, Math.round(usual))} ${Math.round(usual) <= 1 ? 'time' : 'times'} a day${first !== null ? `, the first near ${hourName(first + 30)}` : ''}`);
    const no = lately(n.snoozeLog, now, s);
    if (no.length >= 4) {
      const hours = Array(24).fill(0) as number[];
      no.forEach((m) => hours[toDate(m).getHours()]++);
      const h = hours.indexOf(Math.max(...hours));
      if (hours[h] >= 3) out.push(`${hourName(h * 60)} is a bad time for ${quote(n)}`);
    }
  }
  return out.slice(0, 5);
}

/** Minutes since a habit was last done today; null if not yet. */
export function sinceLast(n: Note, now: Date): number | null {
  const last = timesOn(n, dayKey(now)).at(-1);
  return last ? Math.max(0, (+now - +last) / MIN) : null;
}
