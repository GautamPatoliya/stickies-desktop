import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInput, pickColor } from './parse';
import { nextOccurrence, catchUp, streak, isQuietTime } from './recur';
import { completeNote, createNote, snoozeNote } from './notes';
import { DEFAULT_SETTINGS, type NoteColor, type Settings } from './types';
import { firstDue, STARTERS } from './starters';
import { holdFor } from './hold';
import { describeRepeat, habitLine, lastWeek } from './habits';
import { EMPTY_WHEN, addDays, describe, dueFrom, fmtMinutes, isPast, midnight } from './when';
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

test('habits: repeat labels, week row, kind lines', () => {
  assert.equal(describeRepeat({ kind: 'interval', minutes: 120 }, true), 'every 2h · work hours');
  assert.equal(describeRepeat({ kind: 'interval', minutes: 90 }, false), 'every 1h 30m');
  assert.equal(describeRepeat({ kind: 'weekly', days: [1, 4] }, false), 'mon, thu');
  const week = lastWeek(['2026-12-07', '2026-12-08'], NOW);
  assert.equal(week.length, 7);
  assert.deepEqual(week.slice(-2).map((d) => d.done), [true, true]);
  assert.equal(week[6].today, true);
  assert.equal(habitLine({ doneDays: ['2026-12-07', '2026-12-08'] }, NOW), '2 days in a row');
  assert.equal(habitLine({ doneDays: ['2026-12-01'] }, NOW), 'fresh start today');
  assert.equal(habitLine({ doneDays: [] }, NOW), 'first one today');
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
  assert.equal(describe({ ...EMPTY_WHEN, repeat: { kind: 'interval', minutes: 120 } }, now), 'every 2 hours, in work hours');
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
