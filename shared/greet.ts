import { isQuietTime } from './recur';
import type { Settings } from './types';

/** Everything the greeting looks at. Nothing random: the same moment always says the same thing. */
export interface Moment {
  now: Date;
  settings: Settings;
  /** still to come today */
  left: number;
  /** on the desk now */
  due: number;
  /** finished today */
  done: number;
  /** finished on a day like this, usually */
  usual: number | null;
  /** minutes to the next note */
  next: number | null;
  /** minutes since something was last finished, any day */
  since: number | null;
  /** the stretch of the day this person does most in */
  stride: boolean;
}

const DAY = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** Moves on every day and every couple of hours, and never repeats two days running. */
function turn(now: Date) {
  const day = Math.floor((+now - now.getTimezoneOffset() * 60_000) / 86_400_000);
  return day + Math.floor(now.getHours() / 2);
}
const pick = (xs: string[], now: Date) => xs[turn(now) % xs.length];

/** The first true thing about this moment, said one of a few ways. Most particular first. */
export function greet(m: Moment): string {
  const { now, settings: s } = m;
  const n = s.name || 'there';
  const day = DAY[now.getDay()];
  const at = now.getHours() * 60 + now.getMinutes();
  const works = s.workingDays.includes(now.getDay());
  const say = (...xs: string[]) => pick(xs, now);

  if (m.since !== null && m.since < 4 && m.done > 0) return say(`one less thing, ${n}`, `that's off your mind, ${n}`, `good one, ${n}`);
  if (isQuietTime(now, s)) return now.getHours() < 12 && now.getHours() >= 4 ? say(`up early, ${n}`, `before everyone, ${n}`) : say(`still up, ${n}?`, `it'll keep till morning, ${n}`, `late one, ${n}`);
  if (m.since !== null && m.since > 4 * 1440) return say(`welcome back, ${n}`, `good to see you, ${n}`);
  if (m.due >= 3) return say(`busy desk, ${n}. pick one`, `one at a time, ${n}`);
  if (m.usual !== null && m.done >= 4 && m.done >= m.usual * 1.5) return say(`big ${day}, ${n}`, `you're flying today, ${n}`, `what a ${day}, ${n}`);
  if (m.left === 0 && m.done > 0) return say(`desk's clear, ${n}`, `that's everything, ${n}`, `all done, ${n}`);
  if (!works) return say(`it's ${day}, ${n}`, `no rush today, ${n}`, `a slow ${day}, ${n}`);
  if (at < s.workStartMin) return say(`early one, ${n}`, `morning, ${n}`, `${day} hasn't started yet, ${n}`);
  if (at >= s.workEndMin) return say(`that's a wrap, ${n}`, `good evening, ${n}`, `${day}'s done, ${n}`);
  if (m.next !== null && m.next > 0 && m.next <= 10) return say(`next one's close, ${n}`, `something's coming up, ${n}`);
  if (at < s.workStartMin + 90) {
    if (now.getDay() === s.workingDays.filter(Boolean).sort()[0]) return say(`new week, ${n}`, `${day}, ${n}. start small`);
    return say(`good morning, ${n}`, `morning, ${n}`, `here we go, ${n}`);
  }
  if (at >= s.workEndMin - 60) return say(`nearly there, ${n}`, `winding down, ${n}`, `last bit, ${n}`);
  if (now.getDay() === 5 && at >= 15 * 60) return say(`nearly the weekend, ${n}`, `last stretch, ${n}`);
  if (m.stride) return say(`this is your hour, ${n}`, `in your stride, ${n}`);
  if (m.left >= 7) return say(`a full ${day}, ${n}`, `plenty on today, ${n}`);
  if (m.left <= 2) return say(`a light ${day}, ${n}`, `room to think, ${n}`, `easy ${day}, ${n}`);
  if (at < 12 * 60) return say(`good morning, ${n}`, `${day} morning, ${n}`, `hey ${n}`);
  return say(`good afternoon, ${n}`, `${day} afternoon, ${n}`, `hey ${n}, steady ${day}`);
}

/** The small line under "up next". It adds something the greeting didn't say. */
export function aside(m: Moment): string {
  const { now, settings: s } = m;
  const at = now.getHours() * 60 + now.getMinutes();
  const say = (...xs: string[]) => xs[(turn(now) + 1) % xs.length];
  if (isQuietTime(now, s)) return say('rest counts too', 'nothing lands till morning');
  if (!s.workingDays.includes(now.getDay())) return say('it can all wait', 'nothing here is on fire');
  if (at >= s.workEndMin) return say('logging off is part of the job', 'tomorrow can have the rest');
  if (m.due >= 2) return say('start with the small one', 'the top one first, then see');
  if (m.left === 0 && m.done > 0) return say('nice work today', 'leave it empty a while');
  if (m.usual !== null && m.done > m.usual) return say('more than you usually get through', 'already past your usual');
  if (m.stride) return say('you usually get a lot done around now', 'good time for the hard one');
  if (m.next !== null && m.next > 90) return say('a long clear stretch ahead', 'nothing for a good while');
  if (at < s.workStartMin + 90) return say('slow mornings count too', 'the first one is the hardest');
  return say("no rush, you've got this", 'one thing, then the next', 'small steps are still steps');
}
