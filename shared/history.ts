import { dayKey } from './recur';
import { timesOn } from './habits';
import type { Note } from './types';

/** One thing that happened on a day: a note finished, or a habit done (however many times). */
export interface Entry {
  note: Note;
  /** stopped: a habit that was put away that day */
  kind: 'note' | 'habit' | 'stopped';
  /** when; empty for habit days saved before times were kept */
  times: Date[];
}

/** Everything that was done, by day (YYYY-MM-DD). Notes first in the order they were finished, then habits. */
export function historyByDay(notes: Note[]): Map<string, Entry[]> {
  const days = new Map<string, Entry[]>();
  const add = (key: string, e: Entry) => {
    const list = days.get(key);
    if (list) list.push(e);
    else days.set(key, [e]);
  };
  for (const n of notes) {
    if (n.state === 'done' && n.doneAt) {
      const at = new Date(n.doneAt);
      add(dayKey(at), { note: n, kind: n.repeat.kind === 'none' ? 'note' : 'stopped', times: [at] });
    }
    if (n.repeat.kind === 'none') continue;
    const keys = new Set([...n.doneDays, ...(n.doneLog ?? []).map((m) => dayKey(new Date(m * 60_000)))]);
    for (const key of keys) add(key, { note: n, kind: 'habit', times: timesOn(n, key) });
  }
  const rank = { note: 0, stopped: 1, habit: 2 };
  for (const list of days.values()) list.sort((a, b) => rank[a.kind] - rank[b.kind] || +(a.times[0] ?? 0) - +(b.times[0] ?? 0));
  return days;
}

/** How many times something was ticked off: three glasses of water are three. */
export function doneCount(entries: Entry[] | undefined): number {
  return (entries ?? []).reduce((a, e) => a + (e.kind === 'stopped' ? 0 : Math.max(1, e.times.length)), 0);
}

const clock = (d: Date) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase();

/** The day as plain text, ready to paste into a stand-up or an update. */
export function dayAsText(key: string, entries: Entry[]): string {
  const [y, m, d] = key.split('-').map(Number);
  const title = new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  const lines = entries
    .filter((e) => e.kind !== 'stopped')
    .map((e) => {
      const words = e.note.text.split('\n').map((l, i) => (i ? `  ${l}` : l)).join('\n');
      const steps = e.kind === 'note' ? (e.note.items ?? []).map((i) => `\n  - ${i.text}`).join('') : '';
      const extra = e.kind === 'habit' && e.times.length > 1 ? ` (${e.times.length} times)` : e.times[0] ? ` (${clock(e.times[0])})` : '';
      return `- ${e.note.text.includes('\n') ? words + steps : words + extra + steps}${e.kind === 'note' && e.note.link ? `\n  ${e.note.link}` : ''}`;
    });
  return [title, ...lines].join('\n');
}
