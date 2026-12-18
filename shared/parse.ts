import * as chrono from 'chrono-node';
import { COLORS } from './types';
import type { NoteColor, Repeat } from './types';
import { isListLine } from './lines';
import { trimNote } from './extras';

export interface Parsed {
  title: string;
  dueAt: Date | null;
  repeat: Repeat;
  color: NoteColor;
  /** Short human summary, e.g. "Sun, 7:00 pm · weekly". */
  summary: string;
}

const DAYS: Record<string, number> = {
  sun: 0, sunday: 0, sundays: 0, mon: 1, monday: 1, mondays: 1, tue: 2, tues: 2, tuesday: 2, tuesdays: 2,
  wed: 3, wednesday: 3, wednesdays: 3, thu: 4, thur: 4, thurs: 4, thursday: 4, thursdays: 4,
  fri: 5, friday: 5, fridays: 5, sat: 6, saturday: 6, saturdays: 6,
};
const DAY_RE = '(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day)?s?';

const COLOR_WORDS: [NoteColor, RegExp][] = [
  ['peach', /\b(mom|mum|dad|papa|mummy|call|text|whatsapp|birthday|bday|wife|husband|friend|riya|bro|sis)\b/i],
  ['mint', /\b(water|stretch|walk|gym|meds?|medicine|pill|eye|eyes|posture|breathe|workout|yoga)\b/i],
  ['sky', /\b(sleep|wind down|bed|screens?|relax|night)\b/i],
  ['pink', /\b(meeting|stand-?up|standup|review|submit|deploy|email|report|client|call with|sync|demo|deadline|pr)\b/i],
  ['lilac', /\b(gym bag|pick up|parcel|grocer(y|ies)|buy|shop|order)\b/i],
  ['butter', /\b(pay|bill|rent|emi|recharge|renew|bank)\b/i],
];

/** A color the words suggest ("stand-up" → pink, "water" → mint), or null. */
export function colorFromWords(text: string): NoteColor | null {
  for (const [c, re] of COLOR_WORDS) if (re.test(text)) return c;
  return null;
}

export function guessColor(text: string): NoteColor {
  return colorFromWords(text) ?? 'butter';
}

/**
 * The color for a new note: the words' hint if any, otherwise the color used least
 * among the latest notes, so neighbours on the wall don't all come out butter.
 */
export function pickColor(text: string, recent: NoteColor[]): NoteColor {
  const hinted = colorFromWords(text);
  if (hinted) return hinted;
  const last = recent.slice(-8);
  const count = (c: NoteColor) => last.filter((x) => x === c).length;
  // ties: start after the most recent color, so the sequence keeps moving
  const start = (COLORS.indexOf(last[last.length - 1] ?? 'pink') + 1) % COLORS.length;
  const order = [...COLORS.slice(start), ...COLORS.slice(0, start)];
  return order.reduce((best, c) => (count(c) < count(best) ? c : best), order[0]);
}

const POLITE = /^(remind me to|remind me|remember to|don't forget to|dont forget to)\s+/i;

/** Tidies the gap left where a time was read out of a line. */
function cleanTitle(s: string): string {
  return s
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,;:.-]+|[\s,;:.-]+$/g, '')
    .replace(/\s+\b(at|on|by|in|every|from|for|around)$/i, '')
    .replace(POLITE, '')
    .trim();
}

function extractRepeat(text: string): { repeat: Repeat; rest: string } {
  let m = text.match(/\bevery\s+(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes)\b/i);
  if (m) {
    const n = parseFloat(m[1]);
    const minutes = Math.max(5, Math.round(/^h/i.test(m[2]) ? n * 60 : n));
    return { repeat: { kind: 'interval', minutes }, rest: text.replace(m[0], ' ') };
  }
  m = text.match(/\bevery\s+(hour|half an hour|half hour)\b/i);
  if (m) return { repeat: { kind: 'interval', minutes: /half/i.test(m[1]) ? 30 : 60 }, rest: text.replace(m[0], ' ') };
  m = text.match(/\b(every\s+day|everyday|daily|each day)\b/i);
  if (m) return { repeat: { kind: 'daily' }, rest: text.replace(m[0], ' ') };
  m = text.match(/\b(every\s+weekday|weekdays|on weekdays|every\s+working day|workdays)\b/i);
  if (m) return { repeat: { kind: 'workdays' }, rest: text.replace(m[0], ' ') };
  const multi = new RegExp(`\\bevery\\s+${DAY_RE}(?:\\s*(?:,|and|&)\\s*${DAY_RE})*`, 'i');
  m = text.match(multi);
  const plural = text.match(new RegExp(`\\b(sundays|mondays|tuesdays|wednesdays|thursdays|fridays|saturdays)\\b`, 'i'));
  const hit = m ?? plural;
  if (hit) {
    const days = [...hit[0].toLowerCase().matchAll(new RegExp(DAY_RE, 'gi'))]
      .map((x) => DAYS[x[0].toLowerCase()] ?? DAYS[x[1].toLowerCase()])
      .filter((d) => d !== undefined);
    return { repeat: { kind: 'weekly', days: [...new Set(days)] }, rest: text.replace(hit[0], ' ') };
  }
  return { repeat: { kind: 'none' }, rest: text };
}

function nextAt(from: Date, hours: number, minutes: number, days?: number[]): Date {
  for (let i = 0; i < 8; i++) {
    const d = new Date(from);
    d.setDate(from.getDate() + i);
    d.setHours(hours, minutes, 0, 0);
    if (d > from && (!days || days.includes(d.getDay()))) return d;
  }
  return from;
}

const fmtTime = (d: Date) =>
  d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase();

export function describeWhen(due: Date | null, repeat: Repeat, now = new Date()): string {
  const parts: string[] = [];
  if (due) {
    const same = due.toDateString() === now.toDateString();
    const tmr = new Date(now);
    tmr.setDate(now.getDate() + 1);
    const day = same
      ? 'today'
      : due.toDateString() === tmr.toDateString()
        ? 'tomorrow'
        : due.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).toLowerCase();
    parts.push(`${day}, ${fmtTime(due)}`);
  }
  if (repeat.kind === 'interval') {
    parts.push(repeat.minutes % 60 === 0 ? `every ${repeat.minutes / 60}h` : `every ${repeat.minutes} min`);
  } else if (repeat.kind === 'daily') parts.push('daily');
  else if (repeat.kind === 'workdays') parts.push('work days');
  else if (repeat.kind === 'weekly') {
    const names = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    parts.push(`weekly · ${repeat.days.map((d) => names[d]).join(', ')}`);
  }
  return parts.join(' · ') || 'no time yet';
}

/** Offline plain-language parsing: "standup notes fri 10am", "water every 2h", "send the report at 4pm", "in 20". */
export function parseInput(input: string, now = new Date()): Parsed {
  const note = trimNote(input);
  const lines = note.split('\n');
  if (lines.length === 1) return parseLine(note.trim(), now);
  // more than one line: the time is in the heading, or on a line of its own at the end.
  // list lines are never read, so "2. call at 3pm" stays exactly that. every other line is kept as typed.
  const plain = lines.map((_, i) => i).filter((i) => lines[i].trim() && !isListLine(lines[i]));
  for (const i of new Set([plain[0], plain[plain.length - 1]])) {
    if (i === undefined) continue;
    const p = parseLine(lines[i].trim(), now);
    if (!p.dueAt && p.repeat.kind === 'none') continue;
    // a line that was only a time ("tomorrow 4pm") has done its job
    const kept = [...lines];
    if (p.bare) kept.splice(i, 1);
    else kept[i] = /:\s*$/.test(lines[i]) && !p.title.endsWith(':') ? `${p.title}:` : p.title;
    return { title: trimNote(kept.join('\n')) || note, dueAt: p.dueAt, repeat: p.repeat, color: guessColor(note), summary: p.summary };
  }
  return { title: note.replace(POLITE, ''), dueAt: null, repeat: { kind: 'none' }, color: guessColor(note), summary: describeWhen(null, { kind: 'none' }, now) };
}

function parseLine(raw: string, now: Date): Parsed & { bare: boolean } {
  const { repeat, rest } = extractRepeat(raw);
  // "tomorrow's top 3", "today's update": a possessive day word is part of the title, not a date
  const kept: string[] = [];
  let text = rest.replace(/\b(today|tomorrow|tonight|yesterday)(['’]s)\b/gi, (m) => `\u2060${kept.push(m) - 1}\u2060`);
  let dueAt: Date | null = null;

  const bareIn = text.match(/\bin\s+(\d+)\s*$/i);
  if (bareIn) {
    dueAt = new Date(now.getTime() + parseInt(bareIn[1], 10) * 60_000);
    text = text.replace(bareIn[0], ' ');
  } else {
    const shortcut = text.match(/\b(after lunch|tonight|this evening|tmrw|tmr|tomorrow morning)\b/i);
    if (shortcut) {
      const k = shortcut[1].toLowerCase();
      const base = new Date(now);
      if (k === 'after lunch') dueAt = nextAt(base, 14, 0);
      else if (k === 'tonight' || k === 'this evening') dueAt = nextAt(base, 20, 0);
      else {
        base.setDate(base.getDate() + 1);
        base.setHours(9, 0, 0, 0);
        dueAt = base;
      }
      text = text.replace(shortcut[0], ' ');
      if (k === 'tmrw' || k === 'tmr') {
        dueAt = null;
        text = text.replace(/\s+/g, ' ') + ' tomorrow';
      }
    }
    if (!dueAt) {
      const results = chrono.parse(text, now, { forwardDate: true });
      const r = results[0];
      if (r) {
        dueAt = r.start.date();
        const hasTime = r.start.isCertain('hour');
        if (!hasTime) dueAt.setHours(9, 0, 0, 0);
        if (dueAt <= now && !hasTime) dueAt.setDate(dueAt.getDate() + 1);
        text = text.slice(0, r.index) + ' ' + text.slice(r.index + r.text.length);
      }
    }
  }

  if (repeat.kind === 'interval' && !dueAt) dueAt = new Date(now.getTime() + repeat.minutes * 60_000);
  if ((repeat.kind === 'daily' || repeat.kind === 'workdays') && !dueAt) dueAt = nextAt(now, 9, 0);
  if (repeat.kind === 'weekly') {
    const h = dueAt ? dueAt.getHours() : 9;
    const m = dueAt ? dueAt.getMinutes() : 0;
    dueAt = nextAt(now, h, m, repeat.days);
  }

  text = text.replace(/\u2060(\d+)\u2060/g, (_, i) => kept[Number(i)]);
  // no time read out: the words stay exactly as written
  const timed = !!dueAt || repeat.kind !== 'none';
  const left = timed ? cleanTitle(text) : raw.replace(POLITE, '');
  const title = left || cleanTitle(raw) || raw;
  return { bare: !left, title, dueAt, repeat, color: guessColor(raw), summary: describeWhen(dueAt, repeat, now) };
}
