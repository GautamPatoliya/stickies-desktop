import { nextOccurrence } from './recur';
import type { NoteColor, Repeat, Settings } from './types';

export interface Starter {
  id: string;
  text: string;
  when: string;
  repeat: Repeat;
  /** minutes after midnight for fixed-time starters */
  at?: number;
  workOnly: boolean;
  color: NoteColor;
  on: boolean;
}

/** Office-friendly defaults offered during onboarding. */
export const STARTERS: Starter[] = [
  { id: 'water', text: 'drink water', when: 'every 2h at work', repeat: { kind: 'interval', minutes: 120 }, workOnly: true, color: 'mint', on: true },
  { id: 'stretch', text: 'stretch a little', when: 'every 90 min at work', repeat: { kind: 'interval', minutes: 90 }, workOnly: true, color: 'lilac', on: true },
  { id: 'standup', text: 'stand-up in 5', when: '10:25 am · work days', repeat: { kind: 'workdays' }, at: 10 * 60 + 25, workOnly: false, color: 'peach', on: true },
  { id: 'eyes', text: 'eye break, look far away', when: 'every 20 min at work', repeat: { kind: 'interval', minutes: 20 }, workOnly: true, color: 'sky', on: false },
  { id: 'lunch', text: 'lunch break', when: '1:30 pm · work days', repeat: { kind: 'workdays' }, at: 13 * 60 + 30, workOnly: false, color: 'butter', on: true },
  { id: 'top3', text: "write tomorrow's top 3", when: '5:45 pm · work days', repeat: { kind: 'workdays' }, at: 17 * 60 + 45, workOnly: false, color: 'pink', on: false },
];

export function firstDue(s: Starter, settings: Settings, now = new Date()): Date {
  if (s.at === undefined) return nextOccurrence(s.repeat, now, now, settings, s.workOnly) ?? now;
  const anchor = new Date(now);
  anchor.setHours(Math.floor(s.at / 60), s.at % 60, 0, 0);
  return nextOccurrence(s.repeat, anchor, now, settings, s.workOnly) ?? anchor;
}
