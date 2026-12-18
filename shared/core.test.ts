import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInput, pickColor } from './parse';
import { nextOccurrence, catchUp, streak, isQuietTime } from './recur';
import { completeNote, createNote, restoreNote, snoozeNote, stopHabit, undoLast } from './notes';
import { DEFAULT_SETTINGS, type Note, type NoteColor, type Settings } from './types';
import { firstDue, STARTERS } from './starters';
import { holdFor } from './hold';
import { countOn, describeRepeat, habitLine, lastWeek, timesOn } from './habits';
import { goalToday, hunch, nextFor, noticed, rhythm, roomFor, toWholeDay, usualPerDay } from './sense';
import { greet, type Moment } from './greet';
import { dayAsText, doneCount, historyByDay } from './history';
import { handSize, nextListLine } from './lines';
import { joinNote, splitNote } from './extras';
import { EMPTY_WHEN, addDays, describe, dueFrom, fmtMinutes, isPast, midnight, parseClock } from './when';
import { isWorkTime } from './recur';

// Tuesday 8 Dec 2026, 4:18 pm local
const NOW = new Date(2026, 11, 8, 16, 18);
const S: Settings = { ...DEFAULT_SETTINGS };

test('parses time today', () => {
  const p = parseInput('call mom at 7pm', NOW);
  assert.equal(p.title, 'call mom');
  assert.equal(p.dueAt?.getHours(), 19);
  assert.equal(p.dueAt?.getDate(), 8);
  assert.equal(p.color, 'peach');
});

test('parses weekly repeat with time', () => {
  const p = parseInput('call mom every sunday 7pm', NOW);
  assert.deepEqual(p.repeat, { kind: 'weekly', days: [0] });
  assert.equal(p.dueAt?.getDay(), 0);
  assert.equal(p.dueAt?.getHours(), 19);
  assert.equal(p.title, 'call mom');
});

test('parses interval habit', () => {
  const p = parseInput('drink water every 2h', NOW);
  assert.deepEqual(p.repeat, { kind: 'interval', minutes: 120 });
  assert.equal(p.title, 'drink water');
  assert.equal(p.color, 'mint');
});

test('parses weekday name without time as 9 am', () => {
  const p = parseInput('pay electricity bill fri', NOW);
  assert.equal(p.dueAt?.getDay(), 5);
  assert.equal(p.dueAt?.getHours(), 9);
  assert.equal(p.title, 'pay electricity bill');
});

test('parses bare "in 20" as minutes', () => {
  const p = parseInput('check oven in 20', NOW);
  assert.equal(p.dueAt?.getTime(), NOW.getTime() + 20 * 60_000);
  assert.equal(p.title, 'check oven');
});

test('strips "remind me to"', () => {
  assert.equal(parseInput('remind me to submit the review at 4:30pm', NOW).title, 'submit the review');
});

test('work-only interval waits for the next work block', () => {
  const late = new Date(2026, 11, 8, 18, 30); // 6:30 pm, work ends 7 pm
  const next = nextOccurrence({ kind: 'interval', minutes: 120 }, late, late, S, true)!;
  assert.equal(next.getDate(), 9);
  assert.ok(next.getHours() >= 10 && next.getHours() < 12);
});

test('workdays skip the weekend', () => {
  const fri = new Date(2026, 11, 11, 10, 30);
  const next = nextOccurrence({ kind: 'workdays' }, fri, fri, S, false)!;
  assert.equal(next.getDay(), 1);
  assert.equal(next.getHours(), 10);
});

test('missed repeating note skips ahead instead of flooding', () => {
  const n = createNote({ text: 'stretch', dueAt: new Date(2026, 11, 8, 11, 0).toISOString(), repeat: { kind: 'interval', minutes: 90 } }, S, NOW);
  const due = catchUp(n, NOW, S)!;
  assert.ok(due > NOW);
});

test('done on a repeating note rolls forward and counts streak', () => {
  const n = createNote({ text: 'water', dueAt: NOW.toISOString(), repeat: { kind: 'interval', minutes: 120 } }, S, NOW);
  const d = completeNote(n, S, NOW);
  assert.equal(d.state, 'waiting');
  assert.ok(new Date(d.dueAt!) > NOW);
  assert.equal(streak(d.doneDays, NOW), 1);
});

test('one-off done gets crumpled', () => {
  const n = createNote({ text: 'parcel', dueAt: NOW.toISOString(), repeat: { kind: 'none' } }, S, NOW);
  assert.equal(completeNote(n, S, NOW).state, 'done');
});

test('quiet hours wrap past midnight', () => {
  assert.equal(isQuietTime(new Date(2026, 11, 8, 23, 0), S), true);
  assert.equal(isQuietTime(new Date(2026, 11, 8, 7, 59), S), true);
  assert.equal(isQuietTime(new Date(2026, 11, 8, 12, 0), S), false);
});

test('starter habits land inside work hours and work days', () => {
  const night = new Date(2026, 11, 12, 3, 40); // Saturday 3:40 am
  for (const st of STARTERS.filter((x) => x.workOnly)) assert.ok(isWorkTime(firstDue(st, S, night), S), st.id);
  const standup = firstDue(STARTERS.find((x) => x.id === 'standup')!, S, night);
  assert.equal(standup.getDay(), 1);
  assert.equal(standup.getHours() * 60 + standup.getMinutes(), 10 * 60 + 25);
});

test('a pinned note forgets its spot once done or snoozed', () => {
  const s = { ...DEFAULT_SETTINGS };
  const n = { ...createNote({ text: 'x', dueAt: new Date().toISOString(), repeat: { kind: 'none' } }, s), pin: { x: 40, y: 60 } };
  assert.equal(completeNote(n, s).pin, null);
  assert.equal(snoozeNote(n, 15).pin, null);
});

test('hold: presenting beats focus beats quiet hours', () => {
  const s = { ...DEFAULT_SETTINGS, pausedUntil: null };
  const day = new Date(2026, 11, 8, 15, 0);
  const night = new Date(2026, 11, 8, 23, 0);
  const none = { presenting: false, focus: false };
  assert.equal(holdFor(day, s, none), null);
  assert.equal(holdFor(night, s, none), 'quiet');
  assert.equal(holdFor(night, s, { presenting: false, focus: true }), 'focus');
  assert.equal(holdFor(day, s, { presenting: true, focus: true }), 'presenting');
  assert.equal(holdFor(day, { ...s, pausedUntil: new Date(day.getTime() + 60_000).toISOString() }, none), 'presenting');
});

test('habits: repeat labels', () => {
  assert.equal(describeRepeat({ kind: 'interval', minutes: 120 }, true), 'every 2h · work hours');
  assert.equal(describeRepeat({ kind: 'interval', minutes: 90 }, false), 'every 1h 30m');
  assert.equal(describeRepeat({ kind: 'weekly', days: [1, 4] }, false), 'mon, thu');
});

test('a habit done many times a day is counted through the day, not as a streak', () => {
  let n = createNote({ text: 'drink water', dueAt: NOW.toISOString(), repeat: { kind: 'interval', minutes: 120 }, workOnly: true }, S, NOW);
  assert.equal(roomFor(n, S), 4); // 10 am to 7 pm
  assert.equal(habitLine(n, NOW, 4), 'none yet today');
  const at = (h: number, m = 0) => new Date(2026, 11, 8, h, m);
  for (const t of [at(11), at(13, 5), at(15, 30)]) n = completeNote(n, S, t);
  assert.equal(countOn(n, '2026-12-08'), 3);
  assert.equal(n.doneDays.length, 1);
  assert.deepEqual(timesOn(n, '2026-12-08').map((d) => d.getHours()), [11, 13, 15]);
  assert.equal(habitLine(n, NOW, 4), '1 more would be a good day');
  n = completeNote(n, S, NOW);
  assert.equal(habitLine(n, NOW, 4), "that's today covered");
  // a slip of the finger can be taken back, and the day goes once nothing is left
  for (let i = 0; i < 4; i++) n = undoLast(n, NOW);
  assert.equal(countOn(n, '2026-12-08'), 0);
  assert.deepEqual(n.doneDays, []);
  // nothing today: yesterday is never touched
  const old = { ...n, doneLog: [Math.floor(+new Date(2026, 11, 7, 12) / 60_000)], doneDays: ['2026-12-07'] };
  assert.deepEqual(undoLast(old, NOW), old);
});

test('a once-a-day habit says when it was done; days off are not misses', () => {
  const lunch = createNote({ text: 'lunch break', dueAt: NOW.toISOString(), repeat: { kind: 'workdays' } }, S, NOW);
  assert.equal(habitLine(lunch, NOW, 4), '');
  const done = completeNote(lunch, S, new Date(2026, 11, 8, 13, 34));
  assert.equal(habitLine(done, NOW, 4), 'done at 1:34 pm');
  const week = lastWeek({ ...done, doneDays: ['2026-12-07', '2026-12-08'] }, NOW, S.workingDays);
  assert.deepEqual(week.map((d) => d.count), [0, 0, 0, 0, 0, 1, 1]);
  assert.deepEqual(week.map((d) => d.off), [false, false, false, true, true, false, false]); // wed … sat, sun … tue
});

test('looking back: each day shows its notes and how often habits were done', () => {
  const at = (d: number, h: number) => new Date(2026, 11, d, h);
  const none = { kind: 'none' } as const;
  const report = completeNote(createNote({ text: 'send the report', dueAt: null, repeat: none }, S, NOW), S, at(7, 16));
  let water = createNote({ text: 'drink water', dueAt: null, repeat: { kind: 'interval', minutes: 120 } }, S, NOW);
  for (const t of [at(7, 11), at(7, 13), at(8, 11)]) water = completeNote(water, S, t);
  water = { ...water, doneDays: ['2026-12-01', ...water.doneDays] }; // from before times were kept
  const h = historyByDay([water, report]);
  assert.deepEqual(h.get('2026-12-07')!.map((e) => [e.kind, e.times.length]), [['note', 1], ['habit', 2]]);
  assert.equal(doneCount(h.get('2026-12-07')), 3);
  assert.equal(doneCount(h.get('2026-12-01')), 1);
  assert.equal(doneCount(undefined), 0);
  assert.match(dayAsText('2026-12-07', h.get('2026-12-07')!), /^Monday,? 7 December\n- send the report \(4:00 pm\)\n- drink water \(2 times\)$/);
  // a stopped habit keeps its days, and comes back with a next time
  const stopped = stopHabit(water, at(8, 17));
  assert.deepEqual(historyByDay([stopped]).get('2026-12-08')!.map((e) => e.kind), ['stopped', 'habit']);
  assert.ok(new Date(restoreNote(stopped, S, NOW).dueAt!) > NOW);
  assert.equal(restoreNote(report, S, NOW).dueAt, null);
});

test('a note stays the way it was typed: lines, numbers, indents and gaps', () => {
  const typed = 'Sprint plan:\n1. fix login\n2. ship  the build\n\n   with notes\n3. tell QA';
  const s = splitNote(typed);
  assert.equal(s.body, typed);
  assert.deepEqual(s.items, []);
  const p = parseInput(s.body, NOW);
  assert.equal(p.title, typed);
  assert.equal(p.dueAt, null);
  const n = createNote({ text: p.title, dueAt: null, repeat: { kind: 'none' } }, S, NOW);
  assert.equal(n.text, typed);
  assert.equal(splitNote(joinNote(n)).body, typed);
  assert.equal(parseInput('great work, team!', NOW).title, 'great work, team!');
});

test('a time is read from the heading or the last line, never out of a list', () => {
  const a = parseInput('release prep friday 4pm\n1. tag the build\n2. call ops at 3pm', NOW);
  assert.equal(a.title, 'release prep\n1. tag the build\n2. call ops at 3pm');
  assert.equal(a.dueAt?.getDay(), 5);
  assert.equal(a.dueAt?.getHours(), 16);
  assert.equal(parseInput('review friday 4pm:\n1. demo', NOW).title, 'review:\n1. demo');
  const b = parseInput('1. expenses\n2. timesheet\ntomorrow 11am', NOW);
  assert.equal(b.title, '1. expenses\n2. timesheet');
  assert.equal(b.dueAt?.getHours(), 11);
  const c = parseInput('1. call at 3pm\n2. email at 5pm', NOW);
  assert.equal(c.title, '1. call at 3pm\n2. email at 5pm');
  assert.equal(c.dueAt, null);
});

test('dashes at the end are steps; dashes between lines stay put; the link leaves its line clean', () => {
  const mixed = 'Agenda\n- numbers\nNotes\nall good';
  assert.equal(splitNote(mixed).body, mixed);
  const s = splitNote('read this https://example.com/a, then reply\nthanks\n- one\n- two');
  assert.equal(s.body, 'read this, then reply\nthanks');
  assert.equal(s.link, 'https://example.com/a');
  assert.equal(s.items.length, 2);
  assert.equal(splitNote('plan\nhttps://example.com/a\ndone').body, 'plan\ndone');
});

test('Enter continues a list and an empty item ends it', () => {
  const end = (v: string) => nextListLine(v, v.length);
  assert.equal(end('1. one')?.value, '1. one\n2. ');
  assert.equal(end('x\n  9) nine')?.value, 'x\n  9) nine\n  10) ');
  assert.equal(end('- a')?.value, '- a\n- ');
  assert.deepEqual(end('1. one\n2. '), { value: '1. one\n', caret: 7 });
  assert.equal(end('plain words'), null);
  assert.deepEqual(nextListLine('1. one two', 6), { value: '1. one\n2. two', caret: 10 });
  assert.equal(handSize('call'), 'xl');
  assert.notEqual(handSize('1. a\n2. b\n3. c'), 'xl');
});

test('a typed clock time reads the way an office would', () => {
  const t = (s: string) => { const m = parseClock(s); return m === null ? null : fmtMinutes(m); };
  assert.equal(t('4:30'), '4:30 pm');
  assert.equal(t('9'), '9:00 am');
  assert.equal(t('430pm'), '4:30 pm');
  assert.equal(t('16:05'), '4:05 pm');
  assert.equal(t('12 am'), '12:00 am');
  assert.equal(t('12'), '12:00 pm');
  assert.equal(t('04:30'), '4:30 am');
  assert.equal(t('25:00'), null);
  assert.equal(t('soon'), null);
});

test('when: picker parts turn into the right first time', () => {
  const now = NOW; // Tue 8 Dec 2026, 4:18 pm
  const at = (d: Date | null) => d && `${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  // a time with no day: today if ahead, tomorrow if passed
  assert.equal(at(dueFrom({ ...EMPTY_WHEN, minutes: 17 * 60 + 30 }, now)), '8 17:30');
  assert.equal(at(dueFrom({ ...EMPTY_WHEN, minutes: 9 * 60 }, now)), '9 9:00');
  // a day with no time: 9 am
  assert.equal(at(dueFrom({ ...EMPTY_WHEN, day: addDays(midnight(now), 2) }, now)), '10 9:00');
  // interval with no time: one interval from now
  assert.equal(at(dueFrom({ ...EMPTY_WHEN, repeat: { kind: 'interval', minutes: 120 } }, now)), '8 18:18');
  // a picked day in the past is flagged, not silently moved
  assert.equal(isPast({ ...EMPTY_WHEN, day: midnight(now), minutes: 9 * 60 }, now), true);
  assert.equal(describe({ ...EMPTY_WHEN, day: addDays(midnight(now), 1), minutes: 21 * 60 + 30 }, now), 'tomorrow at 9:30 pm');
  assert.equal(describe({ ...EMPTY_WHEN, repeat: { kind: 'interval', minutes: 120 } }, now), 'every 2 hours');
  assert.equal(describe({ day: null, minutes: 600, repeat: { kind: 'workdays' }, workOnly: false }, now), 'tomorrow at 10:00 am · every work day');
  // weekly mon+thu from a Tuesday afternoon: Thursday
  assert.equal(at(dueFrom({ ...EMPTY_WHEN, minutes: 600, repeat: { kind: 'weekly', days: [1, 4] } }, now)), '10 10:00');
  assert.equal(fmtMinutes(0), '12:00 am');
  assert.equal(fmtMinutes(12 * 60 + 5), '12:05 pm');
});

test('new notes get varied colors unless the words hint one', () => {
  assert.equal(pickColor('call mom', ['butter', 'butter']), 'peach');
  assert.notEqual(pickColor('fix the printer', ['butter', 'butter', 'butter']), 'butter');
  const seq: NoteColor[] = [];
  for (let i = 0; i < 6; i++) seq.push(pickColor('task', seq));
  assert.equal(new Set(seq).size, 6);
});

test('a note keeps what holds it; notes saved before that keep what they showed', async () => {
  const { normalizeNote } = await import('./store');
  const { legacyHold } = await import('./look');
  const n = createNote({ text: 'send the weekly report', dueAt: null, repeat: { kind: 'none' } }, DEFAULT_SETTINGS);
  assert.ok(['tape', 'pin', 'clip'].includes(n.look.hold));
  assert.deepEqual(normalizeNote(n).look, n.look);
  const { hold, pinColor, ...old } = n.look;
  void hold; void pinColor;
  for (const seed of [3, 17, 120, 999_999]) {
    const migrated = normalizeNote({ ...n, look: { ...old, tearSeed: seed } as typeof n.look }).look;
    assert.deepEqual({ hold: migrated.hold, pinColor: migrated.pinColor }, legacyHold(seed));
    assert.deepEqual(normalizeNote({ ...n, look: migrated }).look, migrated);
  }
});

test('snooze offers office-day choices that are still ahead', async () => {
  const { snoozePresets } = await import('./notes');
  const at = (h: number, m = 0) => { const d = new Date(2026, 11, 9, h, m); return d; };
  const morning = snoozePresets(at(10), { workStartMin: 9 * 60 + 30, workEndMin: 18 * 60 + 30 }).map((p) => p.label);
  assert.deepEqual(morning, ['in 15 min', 'in an hour', 'after lunch', 'before you leave']);
  const late = snoozePresets(at(17, 30), { workStartMin: 9 * 60 + 30, workEndMin: 18 * 60 + 30 });
  assert.deepEqual(late.map((p) => p.label), ['in 15 min', 'in an hour', 'tomorrow morning']);
  assert.equal(late[2].at.getHours() * 60 + late[2].at.getMinutes(), 10 * 60);
});

test('a note gets a sticker from its words, or the one picked, or none', async () => {
  const { stickerFor, stickerOf } = await import('./stickers');
  assert.equal(stickerFor('drink water'), 'water');
  assert.equal(stickerFor('chai break at 4'), 'coffee');
  assert.equal(stickerFor("write tomorrow's top 3"), 'plan');
  assert.equal(stickerFor('submit the design review'), 'focus');
  assert.equal(stickerFor('read the onboarding doc'), 'books');
  assert.equal(stickerFor('reply to the client thread'), null);
  assert.equal(stickerOf({ text: 'drink water', sticker: 'none' }), null);
  assert.equal(stickerOf({ text: 'drink water', sticker: 'candle' }), 'candle');
  assert.equal(stickerOf({ text: 'drink water', sticker: null }), 'water');
});

test('doodles are on by default and survive old settings files', async () => {
  const { normalizeSettings } = await import('./store');
  assert.equal(normalizeSettings(null).doodles, true);
  assert.equal(normalizeSettings({ name: 'a' }).doodles, true);
  assert.equal(normalizeSettings({ doodles: false }).doodles, false);
});

test("possessive day words stay in the title: tomorrow's top 3 at 6:30pm", () => {
  const now = new Date(2026, 11, 9, 15, 0);
  const a = parseInput("write tomorrow's top 3 at 6:30pm", now);
  assert.equal(a.title, "write tomorrow's top 3");
  assert.equal(a.dueAt?.getDate(), 9);
  assert.equal(a.dueAt?.getHours(), 18);
  assert.equal(a.dueAt?.getMinutes(), 30);
  assert.equal(parseInput("share today's update at 6pm", now).title, "share today's update");
  assert.equal(parseInput('send the report tomorrow', now).dueAt?.getDate(), 10);
});

test('a note keeps one web link and a checklist, split from what you type', async () => {
  const { splitNote, joinNote, safeLink, linkLabel } = await import('./extras');
  const a = splitNote('review https://github.com/acme/app/pull/12 at 3pm');
  assert.equal(a.body, 'review at 3pm');
  assert.equal(a.link, 'https://github.com/acme/app/pull/12');
  assert.equal(linkLabel(a.link!), 'github.com/acme/app/pull/12');
  assert.equal(splitNote('read www.example.com/doc.').link, 'https://www.example.com/doc');
  assert.equal(safeLink('javascript:alert(1)'), null);
  assert.equal(safeLink('file:///etc/passwd'), null);
  const b = splitNote('release prep friday 4pm\n- tag the build\n- [x] update changelog\n[ ] tell the team');
  assert.equal(b.body, 'release prep friday 4pm');
  assert.deepEqual(b.items, [
    { text: 'tag the build', done: false },
    { text: 'update changelog', done: true },
    { text: 'tell the team', done: false },
  ]);
  assert.equal(joinNote({ text: 'release prep', link: null, items: b.items }), 'release prep\n- tag the build\n- [x] update changelog\n- tell the team');
});

test('a repeating checklist starts fresh after it is done', async () => {
  const { createNote, completeNote } = await import('./notes');
  const { DEFAULT_SETTINGS } = await import('./types');
  const n = createNote({ text: 'monday setup', dueAt: new Date().toISOString(), repeat: { kind: 'daily' }, items: [{ text: 'a', done: true }] }, DEFAULT_SETTINGS);
  assert.equal(completeNote(n, DEFAULT_SETTINGS).items?.[0].done, false);
  assert.equal(createNote({ text: 'x', dueAt: null, repeat: { kind: 'none' }, link: 'javascript:alert(1)' }, DEFAULT_SETTINGS).link, undefined);
});

/* ---------- release notes: CHANGELOG.md is what people read in the app and on GitHub ---------- */
import fs from 'node:fs';
import path from 'node:path';
import { highlights, parseChangelog, parseReleaseBody, releaseHtmlToMarkdown, releaseItem } from './changelog';

const ROOT = path.join(__dirname, '..', '..');

test('the version being built has release notes, with highlights for the update card', () => {
  const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const releases = parseChangelog(fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8'));
  assert.equal(releases[0]?.version, version, 'CHANGELOG.md must start with a section for package.json\'s version');
  const r = releases[0];
  assert.match(r.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(r.intro.length > 0, 'one intro line under the version heading');
  const h = r.sections.find((s) => s.title === 'Highlights');
  assert.ok(h && h.items.length >= 1 && h.items.length <= 3, 'one to three highlights');
  for (const s of r.sections) for (const i of s.items) assert.ok(i.lead && i.text, `"${i.text || i.lead}" needs a **bold lead.** and a sentence`);
  assert.equal(new Set(releases.map((x) => x.version)).size, releases.length, 'each version appears once');
});

test('release lines keep their bold lead', () => {
  assert.deepEqual(releaseItem('* **Never steals focus.** Notes appear quietly.'), { lead: 'Never steals focus.', text: 'Notes appear quietly.' });
  assert.deepEqual(releaseItem('- plain line'), { text: 'plain line' });
});

test('GitHub release HTML reads back to the same highlights', () => {
  const html = '<h2>Stickies 1.1.0</h2><p>Faster.</p><h3>Highlights</h3><ul><li><strong>One.</strong> First &amp; best.</li><li><strong>Two.</strong> Second.</li></ul><h3>Fixes</h3><ul><li><strong>Three.</strong> Third.</li></ul>';
  const body = parseReleaseBody(releaseHtmlToMarkdown(html));
  assert.equal(body.intro, 'Faster.');
  assert.deepEqual(highlights(body).map((i) => i.lead), ['One.', 'Two.']);
  assert.equal(highlights(body)[0].text, 'First & best.');
});

import { FEEDBACK_TO, feedbackDraft, feedbackGmailUrl } from './feedback';

test('feedback opens a filled Gmail compose', () => {
  const ctx = { name: 'Asha', version: '1.0.0', os: 'macOS 15.2' };
  const u = new URL(feedbackGmailUrl(ctx));
  assert.equal(u.host, 'mail.google.com');
  assert.equal(u.searchParams.get('view'), 'cm');
  assert.equal(u.searchParams.get('to'), FEEDBACK_TO);
  assert.equal(u.searchParams.get('su'), 'Stickies feedback from Asha (v1.0.0)');
  const body = u.searchParams.get('body') ?? '';
  assert.match(body, /^Hi Gautam,\n\nThis is Asha\./);
  assert.match(body, /Stickies 1\.0\.0 on macOS 15\.2/);
  const noName = feedbackDraft({ ...ctx, name: ' ' });
  assert.equal(noName.subject, 'Stickies feedback (v1.0.0)');
  assert.ok(!noName.body.includes('This is'));
});

/* ---------------- sense ---------------- */

const water = (over: Partial<Note> = {}) => ({ ...createNote({ text: 'drink water', dueAt: null, repeat: { kind: 'interval', minutes: 120 } }, S, new Date(2026, 10, 1, 9)), ...over });
const stamp = (d: number, h: number, m = 0) => Math.floor(+new Date(2026, 11, d, h, m) / 60_000);
const days = (ds: number[], hs: number[]) => ds.flatMap((d) => hs.map((h) => stamp(d, h)));
const on = (h: number, m = 0) => new Date(2026, 11, 8, h, m);

test('glasses start from the day minus quiet hours', () => {
  assert.equal(goalToday(water(), on(8), S), 7); // 8 am to 10 pm, every 2h
  assert.equal(goalToday(water(), on(8), { ...S, quietStartMin: 20 * 60 }), 6);
  assert.equal(goalToday(water(), on(8), { ...S, quietStartMin: 60, quietEndMin: 9 * 60 }), 8); // quiet from 1 am
  assert.equal(goalToday(water({ workOnly: true }), on(10), S), 4);
});

test('glasses lean to what this person drinks, one small step up', () => {
  const some = water({ doneLog: days([1, 2, 3, 4, 7], [10, 13, 17]) });
  assert.equal(Math.round(usualPerDay(some, on(8), S)!), 3);
  assert.equal(goalToday(some, on(8), S), 4);
  const lots = water({ doneLog: days([2, 3, 4, 7], [8, 9, 10, 11, 12, 14, 16, 18, 20]) });
  assert.equal(goalToday(lots, on(8), S), 9);
  assert.equal(goalToday(some, on(8), { ...S, learn: false }), 7);
  // two days is not a habit yet
  assert.equal(usualPerDay(water({ doneLog: days([4, 7], [10, 13]) }), on(8), S), null);
  // started over: the past no longer counts
  assert.equal(usualPerDay(some, on(8), { ...S, learnFrom: stamp(8, 0) }), null);
});

test('as the day runs out, glasses that no longer fit are let go; ones drunk always stay', () => {
  const two = water({ doneLog: [stamp(8, 10), stamp(8, 13)], doneDays: ['2026-12-08'] });
  assert.equal(goalToday(two, on(13), S), 7);
  assert.equal(goalToday(two, on(20), S), 4);
  assert.equal(goalToday(two, on(21, 30), S), 2);
  assert.equal(goalToday(two, on(23), S), 2);
  assert.equal(goalToday(water(), on(23), S), 1);
  // started this afternoon: the morning was never missed
  assert.equal(goalToday(water({ createdAt: on(16).toISOString() }), on(16), S), 3);
});

test('a habit comes back sooner when behind, later when ahead, and never in quiet hours', () => {
  const gap = (n: Note, now: Date, s = S) => (+nextFor(n, now, s)! - +now) / 60_000;
  const none = water();
  const ahead = water({ doneLog: days([8], [8, 9, 10, 11, 12, 13]), doneDays: ['2026-12-08'] });
  assert.ok(gap(none, on(14)) < 120);
  assert.ok(gap(ahead, on(14)) > 120);
  assert.equal(gap(none, on(14), { ...S, learn: false }), 120);
  for (let h = 0; h < 24; h++) {
    const at = nextFor(none, on(h, 20), S)!;
    assert.ok(at > on(h, 20));
    assert.ok(at.getHours() >= 8 && at.getHours() < 22, `${h}: ${at}`);
  }
  // a time someone chose never moves
  const lunch = createNote({ text: 'lunch', dueAt: on(13, 30).toISOString(), repeat: { kind: 'workdays' } }, S, on(9));
  assert.deepEqual([nextFor(lunch, on(13, 40), S)!.getHours(), nextFor(lunch, on(13, 40), S)!.getMinutes()], [13, 30]);
});

test('it stays away from the time of day a habit keeps being put off', () => {
  const log = days([1, 2, 3, 4, 7], [10, 12, 16]);
  const plain = nextFor(water({ doneLog: log }), on(12), S)!;
  const at = Math.floor(+plain / 60_000) % 1440;
  const off = [1, 2, 3, 4, 7].map((d) => Math.floor(+new Date(2026, 11, d, plain.getHours(), plain.getMinutes()) / 60_000));
  const moved = nextFor(water({ doneLog: log, snoozeLog: off }), on(12), S)!;
  assert.notEqual(Math.floor(+moved / 60_000) % 1440, at);
  const put = snoozeNote(water(), 15, on(14));
  assert.equal(put.snoozeLog!.length, 1);
  assert.equal(snoozeNote(createNote({ text: 'x', dueAt: null, repeat: { kind: 'none' } }, S, NOW), 15, NOW).snoozeLog, undefined);
});

test('old habits move to the whole day once, and come sooner if they were waiting for work', () => {
  const eve = on(19, 30);
  const n = water({ workOnly: true, dueAt: new Date(2026, 11, 9, 11).toISOString() });
  const [moved] = toWholeDay([n], S, eve);
  assert.equal(moved.workOnly, false);
  assert.ok(new Date(moved.dueAt!) < new Date(n.dueAt!));
  const one = createNote({ text: 'report', dueAt: null, repeat: { kind: 'none' }, workOnly: true }, S, NOW);
  assert.equal(toWholeDay([one], S, eve)[0], one);
});

const doneOn = (text: string, d: Date): Note => completeNote(createNote({ text, dueAt: d.toISOString(), repeat: { kind: 'none' } }, S, d), S, d);

test('a note written every friday is offered on friday, at its usual time, and only then', () => {
  const fri = (d: number, m = 11) => new Date(2026, m, d, 16, 0);
  const past = [doneOn('submit timesheet', fri(27, 10)), doneOn('Submit timesheet 2', fri(4)), doneOn('call the vendor', fri(4))];
  const now = new Date(2026, 11, 11, 11, 0);
  const h = hunch(past, now, S)!;
  assert.equal(h.key, 'submit timesheet');
  assert.equal(h.at!.getHours(), 16);
  assert.match(h.why, /fridays/);
  assert.equal(hunch(past, new Date(2026, 11, 10, 11), S), null);
  assert.equal(hunch(past, now, S, (k) => k === 'submit timesheet'), null);
  assert.equal(hunch([...past, createNote({ text: 'submit timesheet', dueAt: null, repeat: { kind: 'none' } }, S, now)], now, S), null);
  assert.equal(hunch(past, now, { ...S, learn: false }), null);
  assert.equal(hunch(past, new Date(2026, 11, 11, 18), S)!.at, null);
});

test('it only says what it has really seen', () => {
  assert.deepEqual(noticed([water()], NOW, S), []);
  assert.equal(rhythm([water()], NOW, S), null);
  const busy = Array.from({ length: 12 }, (_, i) => doneOn(`thing ${i}`, new Date(2026, 10, 16 + i, 11, 10)));
  const said = noticed([...busy, water({ doneLog: days([1, 2, 3, 4, 7], [10, 13, 17]) })], NOW, S);
  assert.match(said[0], /around 11 am/);
  assert.ok(said.some((x) => /about 3 times a day, the first near 10 am/.test(x)), said.join(' | '));
  assert.deepEqual(noticed(busy, NOW, { ...S, learn: false }), []);
});

test('the greeting changes from day to day and follows the moment', () => {
  const m = (now: Date, o: Partial<Moment> = {}): Moment => ({ now, settings: { ...S, name: 'asha' }, left: 4, due: 0, done: 1, usual: null, next: 60, since: 60, stride: false, ...o });
  const week = [7, 8, 9, 10, 11].map((d) => greet(m(new Date(2026, 11, d, 14))));
  for (let i = 1; i < week.length; i++) assert.notEqual(week[i], week[i - 1]);
  assert.ok(week.every((w) => w.includes('asha')));
  const moment = [m(on(14)), m(on(14), { since: 1 }), m(on(14), { left: 0 }), m(on(14), { due: 4 }), m(on(14), { done: 9, usual: 3 }), m(on(14), { since: 9000 }), m(on(23)), m(on(20)), m(new Date(2026, 11, 13, 14))].map(greet);
  assert.equal(new Set(moment).size, moment.length, moment.join(' | '));
});

/* ---------- updates: when to look, when to tell ---------- */

import { isLater, isOffer, isStale, retryIn, tomorrow } from './update-rules';

test('a failed update check tries again in a minute, not in hours', () => {
  assert.equal(retryIn(1), 60_000);
  assert.ok(retryIn(2) > retryIn(1) && retryIn(9) === 60 * 60_000);
  assert.ok(isStale(null, 0, 0));
  assert.ok(isStale(1000, 1, 2000), 'any failure is worth another look');
  assert.ok(!isStale(1000, 0, 2000));
});

test('putting an update off lasts until morning, for that version only', () => {
  const now = new Date(2026, 11, 18, 15, 0);
  const l = { version: '1.2.0', until: +tomorrow(now) };
  assert.equal(tomorrow(now).toString(), new Date(2026, 11, 19, 8, 0).toString());
  assert.ok(isLater(l, '1.2.0', +now));
  assert.ok(!isLater(l, '1.3.0', +now), 'a newer one is new news');
  assert.ok(!isLater(l, '1.2.0', +new Date(2026, 11, 19, 9, 0)));
});

test('an update is offered when there is something to do, not while it downloads', () => {
  assert.ok(!isOffer({ phase: 'downloading', next: '1.2.0', later: false }));
  assert.ok(isOffer({ phase: 'ready', next: '1.2.0', later: false }));
  assert.ok(isOffer({ phase: 'available', next: '1.2.0', later: false }));
  assert.ok(!isOffer({ phase: 'ready', next: '1.2.0', later: true }));
  assert.ok(!isOffer(null));
});
