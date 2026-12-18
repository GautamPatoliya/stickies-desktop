'use client';

import { stickerOf } from '@shared/stickers';
import { mascotFor, Sticker } from '@/components/Stickers';
import { GapDoodles } from '@/components/Doodles';
import { Checklist, LinkChip, toggleItem } from '@/components/NoteExtras';
import { NotePicture } from '@/components/NotePicture';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { api, fmtTime, relative, useNotes, useNow, useSettings } from '@/lib/api';
import { Paper } from '@/components/Paper';
import { Shell, VIEW_HASH, viewFromHash, type View } from '@/components/Shell';
import { pickColor } from '@shared/parse';
import { dayKey } from '@shared/recur';
import { goalToday, inStride, roomFor, usualDone } from '@shared/sense';
import { aside as asideLine, greet, type Moment } from '@shared/greet';
import { DayStrip } from '@/components/DayStrip';
import { HunchNote } from '@/components/HunchNote';
import { doneCount, historyByDay } from '@shared/history';
import { handSize } from '@shared/lines';
import { splitNote } from '@shared/extras';
import { stopHabit } from '@shared/notes';
import { COLORS, type Note, type Settings } from '@shared/types';
import { countOn, describeRepeat, habitLine, isManyTimes, lastWeek } from '@shared/habits';
import { firstDue, STARTERS } from '@shared/starters';
import { LookBack } from '@/components/LookBack';
import { ScrollArea } from '@/components/ScrollArea';
import { Splash } from '@/components/Splash';
import { Tally } from '@/components/Tally';
import { onNoteEnter } from '@/lib/note-keys';
import { Stamp } from '@/components/Stamp';
import { Masonry } from '@/components/Masonry';
import { CoffeeRing, Curl, DayArc, emptyLine, festivalOf, Garland, MarginDoodle, marginNote, paperBurst, Plant, TearCalendar, useOncePerDay, WeekSlip } from '@/components/Desk';
import { ComposerHost, NewNoteButton, useComposer } from '@/components/Composer';


const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** Work hours and quiet hours, for marks that count through the day. */
const SettingsCtx = createContext<Settings | null>(null);

/** Finished for good: a note is thrown away; a habit with days behind it is put in Crumpled, so they stay. */
function tearUp(n: Note) {
  if (n.repeat.kind === 'none' || !n.doneDays.length) return api.remove(n.id);
  const { state, doneAt, pin } = stopHabit(n);
  return api.updateNote(n.id, { state, doneAt, pin });
}

export default function Home() {
  return (
    <>
      <Splash />
      <Wall />
    </>
  );
}

function Wall() {
  const router = useRouter();
  const notes = useNotes();
  const settings = useSettings();
  const now = useNow(1000);
  const [view, setViewState] = useState<View>('wall');
  const writeIn = useOncePerDay('greeting');
  // the view lives in the address (#habits, #crumpled) so the rail can open it from any screen
  useEffect(() => {
    const sync = () => setViewState(viewFromHash(window.location.hash));
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const setView = (v: View) => {
    if (v === 'settings' || v === 'updates') return;
    const h = VIEW_HASH[v];
    history.replaceState(null, '', h || window.location.pathname);
    setViewState(v);
  };

  useEffect(() => {
    if (settings && !settings.onboarded) router.replace('/onboarding/');
  }, [settings, router]);

  const open = notes.filter((n) => n.state !== 'done');
  const byTime = (a: Note, b: Note) => +new Date(a.dueAt ?? 8.64e15) - +new Date(b.dueAt ?? 8.64e15);
  const sorted = [...open].sort(byTime);
  const upNext = sorted.find((n) => n.dueAt) ?? null;
  const rest = sorted.filter((n) => n !== upNext);
  const today = rest.filter((n) => n.state === 'due' || (n.dueAt && sameDay(new Date(n.dueAt), now)));
  const later = rest.filter((n) => !today.includes(n));
  const crumpled = notes.filter((n) => n.state === 'done' && n.repeat.kind === 'none').sort((a, b) => +new Date(b.doneAt!) - +new Date(a.doneAt!));
  const crumpledToday = crumpled.filter((n) => sameDay(new Date(n.doneAt!), now));
  const days = useMemo(() => historyByDay(notes), [notes]);
  const doneToday = doneCount(days.get(dayKey(now)));
  const dueNow = open.filter((n) => n.state === 'due').length;
  // the week so far, from Monday
  const weekStart = new Date(now);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const weekDone = crumpled.filter((n) => new Date(n.doneAt!) >= weekStart).length;
  const weekKeys = new Set(Array.from({ length: 7 }, (_, i) => dayKey(new Date(+weekStart + i * 86_400_000))));
  const weekHabits = notes.reduce((a, n) => a + (n.repeat.kind === 'none' ? 0 : [...weekKeys].reduce((c, k) => c + countOn(n, k), 0)), 0);

  const todayCount = today.length + (upNext && upNext.dueAt && sameDay(new Date(upNext.dueAt), now) ? 1 : 0);

  const minute = Math.floor(+now / 60_000);
  // everything the greeting and the small line react to, worked out once a minute and when a note changes
  const moment = useMemo<Moment | null>(() => {
    if (!settings) return null;
    const last = notes.reduce((a, n) => Math.max(a, n.doneAt ? +new Date(n.doneAt) : 0, (n.doneLog?.at(-1) ?? 0) * 60_000), 0);
    const ahead = upNext?.dueAt && upNext.state === 'waiting' ? (+new Date(upNext.dueAt) - +now) / 60_000 : null;
    const ticks = notes.filter((n) => !isManyTimes(n));
    return {
      now,
      settings,
      left: todayCount,
      due: dueNow,
      done: doneCount(historyByDay(ticks).get(dayKey(now))),
      usual: usualDone(notes, now, settings),
      next: ahead,
      since: last ? (+now - last) / 60_000 : null,
      stride: inStride(notes, now, settings),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes, settings, minute]);

  // time-dependent text only after settings load in the browser (prerender has neither)
  if (!settings || !moment) return <Shell view={view} onView={setView}><div /></Shell>;

  const hello = greet(moment);
  return (
    <SettingsCtx.Provider value={settings}>
    <ComposerHost settings={settings} notes={notes}>
    <Shell view={view} onView={setView}>
      <ScrollArea key={view} className="wall-scroll">
      <main className={`wall ${now.getDay() === 5 ? 'friday' : ''} ${festivalOf(now) ? 'festive' : ''}`}>
        {settings.doodles && <GapDoodles scope={view} />}
        {view === 'wall' && <MarginDoodle now={now} />}
        <Garland now={now} />
        {view === 'wall' && <CoffeeRing now={now} />}
        <header>
          <div className="head-l">
            <TearCalendar now={now} />
            <div>
            <h1 key={hello} className={writeIn ? 'write-in' : 'say'}>
              {hello}
              <Sticker name={mascotFor(now, settings.workEndMin)} size={52} rotate={-8} className="head-mascot" title="hi" />
            </h1>
            <div className="sub">
              {todayCount} {todayCount === 1 ? 'thing' : 'things'} today · {doneToday} done ·{' '}
              {dueNow ? `${dueNow} waiting on your desk` : 'nothing overdue'}
            </div>
            </div>
          </div>
          <div className="head-r">
            {now.getMinutes() === 11 && now.getHours() % 12 === 11 && <Sticker name="wish" size={64} rotate={-6} className="wish-stk" title="11:11, make a wish" />}
            {view !== 'wall' && <DayArc now={now} settings={settings} />}
            <NewNoteButton paper={settings.defaultPaper} color={pickColor('', notes.map((n) => n.color))} />
          </div>
        </header>


        {view === 'wall' && <DayStrip notes={notes} now={now} settings={settings} />}
        {view === 'crumpled' ? (
          <LookBack notes={notes} now={now} />
        ) : (
          <section className="board">
            <div className="board-side">
              <div className="bs-next">
              <div className="label">up next</div>
              {upNext ? <UpNext note={upNext} now={now} /> : <div className="empty-hero">
                  <Sticker name={mascotFor(now, settings.workEndMin)} size={70} rotate={6} className="eh-stk" />
                  nothing scheduled.<br />enjoy the quiet.
                </div>}
              </div>
              <div className="bs-more">
              <div className="vibe">
                {asideLine(moment)}
                {now.getHours() * 60 + now.getMinutes() >= settings.workEndMin - 60 && <Sticker name="candle" size={46} rotate={4} className="vibe-stk" title="winding down" />}
              </div>
              {view === 'wall' && <HunchNote notes={notes} now={now} settings={settings} />}
              <WeekSlip done={weekDone} habits={weekHabits} now={now} />
              </div>
            </div>
            <div>
              {view === 'repeat' ? (
                <Habits notes={open.filter((n) => n.repeat.kind !== 'none')} now={now} settings={settings} />
              ) : (
                <>
                  <Section title="today" notes={today} now={now} empty={emptyLine('today', now, doneToday)} />
                  <Section title="later" notes={later} now={now} empty={emptyLine('later', now, doneToday)} />
                  {crumpledToday.length > 0 && (
                    <div className="crumple">
                      <div className="balls">
                        {crumpledToday.slice(0, 3).map((n) => (
                          <div className="ball" key={n.id} />
                        ))}
                      </div>
                      <span>
                        {crumpledToday.length} crumpled today · <u onClick={() => setView('crumpled')}>see</u>
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
          </section>
        )}
      </main>
      </ScrollArea>
    </Shell>
    </ComposerHost>
    </SettingsCtx.Provider>
  );
}

function UpNext({ note, now }: { note: Note; now: Date }) {
  const due = new Date(note.dueAt!);
  const ms = due.getTime() - now.getTime();
  const mins = Math.max(0, Math.ceil(ms / 60_000));
  const created = new Date(note.createdAt).getTime();
  const total = Math.max(due.getTime() - created, 60_000);
  const pct = Math.min(100, Math.max(0, 100 - (ms / total) * 100));
  const big = mins >= 60 ? { n: `${Math.floor(mins / 60)}h`, u: mins % 60 ? `${mins % 60}m` : '' } : { n: String(mins), u: 'min' };
  return (
    <motion.div className="hero" key={note.id} initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 20 }}>
      <Paper paper={note.paper} color={note.color} look={{ ...note.look, tilt: -2 }}>
        <h3 className={`hand sz-${handSize(note.text)}`}>{note.text}</h3>
        <Extras note={note} />
        <Today note={note} now={now} />
        <div className="count-row">
          <div className="count">
            {note.state === 'due' ? 'now' : big.n}
            {note.state !== 'due' && <small> {big.u}</small>}
          </div>
          {stickerOf(note) && <Sticker name={stickerOf(note)!} size={76} rotate={(note.look.tearSeed % 20) - 6} className="un-stk" />}
        </div>
        <div className="bar"><i style={{ width: `${note.state === 'due' ? 100 : pct}%` }} /></div>
        <div className="t">
          <span className="live" /> {fmtTime(due)}
          {note.repeat.kind !== 'none' && <span className="rep">{describeRepeat(note.repeat, false)}</span>}
        </div>
        <div className="acts">
          <button onClick={() => void api.snooze(note.id, 15)} title="back in 15 minutes">In a bit</button>
          <button className="p" onClick={(e) => {
            paperBurst(e.clientX, e.clientY);
            void api.done(note.id);
          }}>
            {note.state === 'due' ? 'Done' : 'Done early'}
          </button>
        </div>
      </Paper>
    </motion.div>
  );
}

/** How many times today, on notes that come round all day. */
function Today({ note, now }: { note: Note; now: Date }) {
  const settings = useContext(SettingsCtx);
  if (!settings || !isManyTimes(note)) return null;
  return <Tally note={note} now={now} settings={settings} />;
}

/** A note's link and checklist. Ticking the last step finishes the note. */
function Extras({ note }: { note: Note }) {
  const at = useRef<HTMLDivElement>(null);
  const items = note.items ?? [];
  if (!note.link && !items.length) return null;
  return (
    <div className="extras" ref={at}>
      {note.link && <LinkChip url={note.link} />}
      {items.length > 0 && (
        <Checklist
          items={items}
          onToggle={(i) => {
            if (!toggleItem(note, i)) return;
            setTimeout(() => {
              const r = at.current?.getBoundingClientRect();
              if (r) paperBurst(r.left + r.width / 2, r.top + r.height / 2);
              void api.done(note.id);
            }, 450);
          }}
        />
      )}
    </div>
  );
}

function Section({ title, notes, now, empty }: { title: string; notes: Note[]; now: Date; empty: string }) {
  return (
    <>
      <div className="sec">
        {title}
        {notes.length > 0 && <em className="count">{notes.length}</em>}
      </div>
      {notes.length === 0 ? (
        <div className="nothing">
          {empty}
          <svg className="tick-doodle" viewBox="0 0 40 24" aria-hidden>
            <path d="M3 13c3 2 5 5 7 8 5-9 14-16 27-19" />
          </svg>
        </div>
      ) : (
        <Masonry items={notes} span={(n) => (handSize(n.text) === 'xs' ? 2 : 1)} render={(n) => <WallNote note={n} now={now} />} />
      )}
    </>
  );
}

function WallNote({ note, now }: { note: Note; now: Date }) {
  const { open } = useComposer();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note.text);
  useEffect(() => {
    if (!editing) setText(note.text);
  }, [note.text, editing]);
  const due = note.dueAt ? new Date(note.dueAt) : null;
  const when = due
    ? sameDay(due, now)
      ? `${fmtTime(due)} · ${relative(due, now)}`
      : `${due.toLocaleDateString('en-IN', { weekday: 'short' }).toLowerCase()} · ${fmtTime(due)}`
    : 'no time';
  const size = handSize(editing ? text : note.text);
  const save = () => {
    setEditing(false);
    // a link or "- steps" added here are lifted out like in the composer; every other line stays as typed
    const v = splitNote(text);
    if (!v.body || text === note.text) return setText(note.text);
    void api.updateNote(note.id, {
      text: v.body,
      ...(v.link ? { link: v.link } : {}),
      ...(v.items.length ? { items: [...(note.items ?? []), ...v.items] } : {}),
    });
  };
  const nextColor = COLORS[(COLORS.indexOf(note.color) + 1) % COLORS.length];
  const aside = editing ? null : marginNote(note, now);
  const [picture, setPicture] = useState(false);
  return (
    <div className={`wn ${editing ? 'editing' : ''}`}>
      <AnimatePresence>{picture && <NotePicture note={note} onClose={() => setPicture(false)} />}</AnimatePresence>
      <span className="wn-hint">{editing ? 'enter to save · shift enter for a new line' : 'double-click to edit'}</span>
      <Paper paper={note.paper} color={note.color} look={note.look} onDoubleClick={editing ? undefined : () => setEditing(true)} sticker={stickerOf(note)}>
        {note.state === 'waiting' && now.getTime() - new Date(note.createdAt).getTime() > 3 * 86_400_000 && <Curl />}
        <div className="tools">
          <button title="edit time, paper, color" aria-label="edit" onClick={() => open({ note })}>
            <svg viewBox="0 0 12 12"><path d="M7.8 2.4l1.8 1.8M2.5 9.5l.5-2.3 5.2-5.2 1.8 1.8L4.8 9z" /></svg>
          </button>
          {note.paper === 'sticky' && (
            <button title="change color" aria-label="change color" className="swatch" style={{ background: `var(--${nextColor})` }} onClick={() => void api.updateNote(note.id, { color: nextColor })} />
          )}
          <button className="pic-btn" title="copy or save as a picture" aria-label="picture" onClick={() => setPicture(true)}>
            <svg viewBox="0 0 12 12"><rect x="1.8" y="2.6" width="8.4" height="6.8" rx="1.4" /><path d="M2.4 8.6l2.4-2.4 1.6 1.6 1.2-1.2 1.8 1.8" /></svg>
          </button>
          <button title="done" aria-label="done" onClick={(e) => {
            paperBurst(e.clientX, e.clientY);
            void api.done(note.id);
          }}>
            <svg viewBox="0 0 12 12"><path d="M2.5 6.5l2.3 2.3L9.5 3.5" /></svg>
          </button>
          <button title="tear up" aria-label="delete" onClick={() => void tearUp(note)}>
            <svg viewBox="0 0 12 12"><path d="M3 3l6 6M9 3l-6 6" /></svg>
          </button>
        </div>
        {editing ? (
          <textarea
            className={`hand edit sz-${size}`}
            autoFocus
            onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              onNoteEnter(e, save);
              if (e.key === 'Escape') {
                setText(note.text);
                setEditing(false);
              }
            }}
          />
        ) : (
          <h3 className={`hand sz-${size}`}>{note.text}</h3>
        )}
        {!editing && <Extras note={note} />}
        {!editing && <Today note={note} now={now} />}
        <div className="t">
          {note.state === 'due' && <span className="due-tag">on your desk ·</span>}
          {when}
          {note.repeat.kind !== 'none' && <span className="rep">{describeRepeat(note.repeat, false)}</span>}
        </div>
      </Paper>
      {aside && (
        <div className="margin-note hand">
          <svg viewBox="0 0 26 16" aria-hidden><path d="M24 2C17 3 9 6 4 13m0 0l-.5-5m.5 5l5-1.5" /></svg>
          {aside}
        </div>
      )}
    </div>
  );
}

/** Repeating notes as habits: what, how often, the last week in stamps, and one kind line. */
function Habits({ notes, now, settings }: { notes: Note[]; now: Date; settings: Settings }) {
  const { open } = useComposer();
  const have = new Set(notes.map((n) => n.text.toLowerCase()));
  const often = notes.filter(isManyTimes);
  const once = notes.filter((n) => !isManyTimes(n));
  // days this week with any habit done: what the plant grows from
  const kept = new Set(notes.flatMap((n) => lastWeek(n, now, settings.workingDays).filter((d) => d.count).map((d) => d.key))).size;
  const ideas = STARTERS.filter((s) => !have.has(s.text.toLowerCase()));
  return (
    <>
      <ViewIntro
        title="habits"
        lead="little things that come back on their own. the ones that come round all day fit themselves to your hours and to you: how much you manage, and when you'd rather not be asked."
        how={[
          ['had one?', 'press an empty mark. press a full one to take it back'],
          ['change', 'double-click a card, or ✎'],
          ['stop', '✕ on a card'],
        ]}
        action={
          <div className="vi-side">
            <Plant days={kept} />
            <button className="nb sm" onClick={() => open({ repeat: { kind: 'interval', minutes: 120 }, workOnly: false })}><svg viewBox="0 0 12 12" className="nb-plus"><path d="M6 2.5v7M2.5 6h7" /></svg>new habit</button>
          </div>
        }
      />
      {notes.length === 0 ? (
        <div className="nothing">
          <Sticker name="water" size={54} rotate={-6} />
          no habits yet. one small one is plenty to start.
        </div>
      ) : (
        [
          ['through the day', often] as const,
          ['once a day', once] as const,
        ].map(
          ([title, list]) =>
            list.length > 0 && (
              <section key={title}>
                <div className="sec">{title}</div>
                <motion.div className="habits" layout>
                  <AnimatePresence>
                    {list.map((n) => (
                      <HabitCard key={n.id} note={n} now={now} settings={settings} />
                    ))}
                  </AnimatePresence>
                </motion.div>
              </section>
            ),
        )
      )}
      {ideas.length > 0 && (
        <div className="ideas">
          <span className="k">ideas</span>
          {ideas.map((s) => (
            <button
              key={s.id}
              className="chip"
              title={s.when}
              onClick={() =>
                void api.createNote({ text: s.text, dueAt: firstDue(s, settings, new Date()).toISOString(), repeat: s.repeat, workOnly: s.workOnly, color: s.color })
              }
            >
              + {s.text}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function HabitCard({ note, now, settings }: { note: Note; now: Date; settings: Settings }) {
  const { open } = useComposer();
  const many = isManyTimes(note);
  const goal = goalToday(note, now, settings);
  // a day it doesn't come round isn't a miss, so it isn't shown for once-a-day habits
  const week = lastWeek(note, now, settings.workingDays).filter((d) => many || !d.off || d.count > 0);
  const doneToday = countOn(note, dayKey(now)) > 0;
  const line = habitLine(note, now, goal);
  const tall = Math.max(roomFor(note, settings), goal, ...week.map((d) => d.count));
  const due = note.dueAt ? new Date(note.dueAt) : null;
  const next = note.state === 'due' ? 'on your desk now' : due ? `next ${sameDay(due, now) ? fmtTime(due) : relative(due, now)}` : '';
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -20, rotate: -4 }}
      animate={{ opacity: 1, y: 0, rotate: 0 }}
      exit={{ opacity: 0, y: 10, transition: { duration: 0.2 } }}
      transition={{ type: 'spring', stiffness: 300, damping: 22 }}
    >
      <Paper paper={note.paper} color={note.color} look={note.look} className="habit" onDoubleClick={() => open({ note })} sticker={stickerOf(note)}>
        <div className="tools">
          <button title="change it" aria-label="edit" onClick={() => open({ note })}>
            <svg viewBox="0 0 12 12"><path d="M7.8 2.4l1.8 1.8M2.5 9.5l.5-2.3 5.2-5.2 1.8 1.8L4.8 9z" /></svg>
          </button>
          {!many && !doneToday && (
            <button title="done today" aria-label="done today" onClick={(e) => {
              paperBurst(e.clientX, e.clientY);
              void api.done(note.id);
            }}>
              <svg viewBox="0 0 12 12"><path d="M2.5 6.5l2.3 2.3L9.5 3.5" /></svg>
            </button>
          )}
          <button title="stop this habit" aria-label="delete" onClick={() => void tearUp(note)}>
            <svg viewBox="0 0 12 12"><path d="M3 3l6 6M9 3l-6 6" /></svg>
          </button>
        </div>
        <h3 className="hand">{note.text}</h3>
        <div className="t">
          {describeRepeat(note.repeat, note.workOnly, settings.learn !== false)}
          {next && ` · ${next}`}
        </div>
        {many ? (
          <>
            <Tally note={note} now={now} settings={settings} size={30} />
            <div className="wbars" aria-label="the last seven days">
              {week.map((d) => (
                <span key={d.key} className={`${d.today ? 'today' : ''}${d.off && !d.count ? ' off' : ''}`} title={`${d.key}: ${d.count}`}>
                  <i><b style={{ height: `${Math.min(100, (d.count / tall) * 100)}%` }} /></i>
                  {d.label}
                </span>
              ))}
            </div>
          </>
        ) : (
          <div className="week">
            {week.map((d, i) => (
              <span key={d.key} className={`${d.today ? 'today' : ''}${d.count ? ' done' : ''}`} title={d.key}>
                <i>{d.count > 0 && <Stamp size={24} angle={((note.look.tearSeed >> i) % 30) - 15} />}</i>
                {d.label}
              </span>
            ))}
          </div>
        )}
        {line && <div className="line">{line}</div>}
      </Paper>
    </motion.div>
  );
}

/** The top of Habits: what this is, and how to use it, in one glance. */
function ViewIntro({ title, lead, how, action }: { title: string; lead: string; how: [string, string][]; action?: ReactNode }) {
  return (
    <div className="view-intro">
      <div className="vi-text">
        <h2 className="hand">{title}</h2>
        <p>{lead}</p>
        <div className="vi-how">
          {how.map(([k, v]) => (
            <span key={k}>
              <b>{k}</b> {v}
            </span>
          ))}
        </div>
      </div>
      {action}
    </div>
  );
}
