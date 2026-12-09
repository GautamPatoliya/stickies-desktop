'use client';

import { stickerOf } from '@shared/stickers';
import { mascotFor, Sticker } from '@/components/Stickers';
import { GapDoodles } from '@/components/Doodles';
import { Checklist, LinkChip, toggleItem } from '@/components/NoteExtras';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { api, fmtTime, relative, useNotes, useNow, useSettings } from '@/lib/api';
import { Paper } from '@/components/Paper';
import { Shell, VIEW_HASH, viewFromHash, type View } from '@/components/Shell';
import { pickColor } from '@shared/parse';
import { dayKey, isQuietTime, isWorkTime, streak } from '@shared/recur';
import { COLORS, type Note, type Settings } from '@shared/types';
import { describeRepeat, habitLine, lastWeek } from '@shared/habits';
import { firstDue, STARTERS } from '@shared/starters';
import { Stamp } from '@/components/Stamp';
import { Masonry } from '@/components/Masonry';
import { CoffeeRing, Curl, DayArc, emptyLine, festivalOf, Garland, lightOf, MarginDoodle, marginNote, paperBurst, Plant, TearCalendar, useOncePerDay, WeekSlip } from '@/components/Desk';
import { ComposerHost, NewNoteButton, useComposer } from '@/components/Composer';


function greeting(name: string, now: Date) {
  const n = name || 'there';
  const day = now.toLocaleDateString('en-IN', { weekday: 'long' }).toLowerCase();
  const h = now.getHours();
  if (h < 12) return `good morning, ${n}`;
  if (h >= 21) return `late one, ${n}`;
  return `hey ${n}, chill ${day} so far`;
}

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

export default function Wall() {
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
    if (v === 'settings') return;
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
  const crumpled = notes.filter((n) => n.state === 'done').sort((a, b) => +new Date(b.doneAt!) - +new Date(a.doneAt!));
  const crumpledToday = crumpled.filter((n) => sameDay(new Date(n.doneAt!), now));
  const doneToday = crumpledToday.length + notes.filter((n) => n.repeat.kind !== 'none' && n.doneDays.at(-1) === dayKey(now)).length;
  const dueNow = open.filter((n) => n.state === 'due').length;
  const habits = notes
    .filter((n) => n.repeat.kind !== 'none')
    .map((n) => ({ n, d: streak(n.doneDays, now) }))
    .filter((x) => x.d >= 2)
    .slice(0, 3);
  // the week so far, from Monday
  const weekStart = new Date(now);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const weekDone = crumpled.filter((n) => new Date(n.doneAt!) >= weekStart).length;
  const weekKeys = new Set(Array.from({ length: 7 }, (_, i) => dayKey(new Date(+weekStart + i * 86_400_000))));
  const weekHabitDays = notes.reduce((a, n) => a + n.doneDays.filter((d) => weekKeys.has(d)).length, 0);

  const todayCount = today.length + (upNext && upNext.dueAt && sameDay(new Date(upNext.dueAt), now) ? 1 : 0);

  // time-dependent text only after settings load in the browser (prerender has neither)
  if (!settings) return <Shell view={view} onView={setView}><main className="wall" /></Shell>;

  return (
    <ComposerHost settings={settings} notes={notes}>
    <Shell view={view} onView={setView}>
      <main className={`wall ${now.getDay() === 5 ? 'friday' : ''} ${festivalOf(now) ? 'festive' : ''}`} data-light={lightOf(now)}>
        {settings.doodles && <GapDoodles key={view} scope={view} />}
        {view === 'wall' && <MarginDoodle now={now} />}
        <Garland now={now} />
        {view === 'wall' && <CoffeeRing now={now} />}
        <header>
          <div className="head-l">
            <TearCalendar now={now} />
            <div>
            <h1 className={writeIn ? 'write-in' : undefined}>
              {greeting(settings.name, now)}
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
            <DayArc now={now} settings={settings} />
            <div className="streaks">
              {habits.map(({ n, d }) => (
                <span className="pill" key={n.id}>
                  <i style={{ background: `var(--${n.color})`, filter: 'saturate(1.6) brightness(.85)' }} />
                  {n.text} <b>{d} days</b>
                </span>
              ))}
            </div>
            <NewNoteButton paper={settings.defaultPaper} color={pickColor('', notes.map((n) => n.color))} />
          </div>
        </header>


        {view === 'crumpled' ? (
          <Crumpled notes={crumpled} />
        ) : (
          <section className="board">
            <div>
              <div className="label">UP NEXT</div>
              {upNext ? <UpNext note={upNext} now={now} /> : <div className="empty-hero">
                  <Sticker name={mascotFor(now, settings.workEndMin)} size={70} rotate={6} className="eh-stk" />
                  nothing scheduled.<br />enjoy the quiet.
                </div>}
              <div className="vibe">
                {vibeLine(now, settings, { dueNow, left: todayCount, done: doneToday })}
                {now.getHours() * 60 + now.getMinutes() >= settings.workEndMin - 60 && <Sticker name="candle" size={46} rotate={4} className="vibe-stk" title="winding down" />}
              </div>
              <WeekSlip done={weekDone} habitDays={weekHabitDays} now={now} />
            </div>
            <div>
              {view === 'repeat' ? (
                <Habits notes={open.filter((n) => n.repeat.kind !== 'none')} now={now} settings={settings} />
              ) : (
                <>
                  <Section title="TODAY" notes={today} now={now} empty={emptyLine('today', now, doneToday)} />
                  <Section title="LATER" notes={later} now={now} empty={emptyLine('later', now, doneToday)} />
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
    </Shell>
    </ComposerHost>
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
        <h3 className="hand">{note.text}</h3>
        <Extras note={note} />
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
          {note.repeat.kind !== 'none' && <span className="rep">↻ repeat</span>}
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
        <Masonry items={notes} span={(n) => (sizeOf(n.text) === 'xs' ? 2 : 1)} render={(n) => <WallNote note={n} now={now} />} />
      )}
    </>
  );
}

/** Handwriting shrinks as there's more to say, like on a real sticky; the longest get a wider sheet. */
function sizeOf(text: string): 'xl' | 'l' | 'm' | 's' | 'xs' {
  const n = text.length;
  if (n <= 22) return 'xl';
  if (n <= 48) return 'l';
  if (n <= 90) return 'm';
  if (n <= 160) return 's';
  return 'xs';
}

function WallNote({ note, now }: { note: Note; now: Date }) {
  const { open } = useComposer();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note.text);
  const [boxH, setBoxH] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!editing) setText(note.text);
  }, [note.text, editing]);
  const due = note.dueAt ? new Date(note.dueAt) : null;
  const when = due
    ? sameDay(due, now)
      ? `${fmtTime(due)} · ${relative(due, now)}`
      : `${due.toLocaleDateString('en-IN', { weekday: 'short' }).toLowerCase()} · ${fmtTime(due)}`
    : 'no time';
  const size = sizeOf(note.text);
  const startEdit = () => {
    // the text box takes exactly the space the words had, so the note never changes size
    setBoxH(title.current?.offsetHeight ?? 0);
    setEditing(true);
  };
  const save = () => {
    setEditing(false);
    const v = text.trim();
    if (v && v !== note.text) void api.updateNote(note.id, { text: v });
    else setText(note.text);
  };
  const nextColor = COLORS[(COLORS.indexOf(note.color) + 1) % COLORS.length];
  const aside = editing ? null : marginNote(note, now);
  // a picture of this note, taken from the window itself
  const box = useRef<HTMLDivElement>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 2200);
    return () => clearTimeout(t);
  }, [flash]);
  const picture = async (mode: 'copy' | 'save') => {
    setShareOpen(false);
    const wn = box.current;
    const sheet = wn?.querySelector<HTMLElement>('.paper-wrap');
    if (!wn || !sheet) return;
    sheet.scrollIntoView({ block: 'nearest' });
    wn.classList.add('snapping');
    await new Promise((r) => setTimeout(r, 180));
    const r = sheet.getBoundingClientRect();
    const pad = 30;
    const x = Math.max(0, r.left - pad);
    const y = Math.max(0, r.top - pad);
    const rect = { x, y, width: Math.min(window.innerWidth, r.right + pad) - x, height: Math.min(window.innerHeight, r.bottom + pad) - y };
    const res = await api.noteImage(rect, mode, note.text);
    wn.classList.remove('snapping');
    if (res?.mock) setFlash('pictures work in the desktop app');
    else if (res?.ok) setFlash(mode === 'copy' ? 'copied. paste it anywhere' : 'saved');
  };
  return (
    <div ref={box} className={`wn ${editing ? 'editing' : ''} ${shareOpen ? 'sharing' : ''}`}>
      <AnimatePresence>
        {flash && (
          <motion.span className="wn-flash hand" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {flash}
          </motion.span>
        )}
      </AnimatePresence>
      <span className="wn-hint">{editing ? 'enter to save · esc to cancel' : 'double-click to edit'}</span>
      <Paper paper={note.paper} color={note.color} look={note.look} onDoubleClick={editing ? undefined : startEdit} sticker={stickerOf(note)}>
        {note.state === 'waiting' && now.getTime() - new Date(note.createdAt).getTime() > 3 * 86_400_000 && <Curl />}
        <div className="tools">
          <button title="edit time, paper, color" aria-label="edit" onClick={() => open({ note })}>
            <svg viewBox="0 0 12 12"><path d="M7.8 2.4l1.8 1.8M2.5 9.5l.5-2.3 5.2-5.2 1.8 1.8L4.8 9z" /></svg>
          </button>
          {note.paper === 'sticky' && (
            <button title="change color" aria-label="change color" className="swatch" style={{ background: `var(--${nextColor})` }} onClick={() => void api.updateNote(note.id, { color: nextColor })} />
          )}
          <span className="share">
            <button title="copy or save as a picture" aria-label="picture" aria-expanded={shareOpen} onClick={() => setShareOpen((v) => !v)}>
              <svg viewBox="0 0 12 12"><rect x="1.8" y="2.6" width="8.4" height="6.8" rx="1.4" /><path d="M2.4 8.6l2.4-2.4 1.6 1.6 1.2-1.2 1.8 1.8" /><circle cx="7.9" cy="4.6" r=".7" /></svg>
            </button>
            {shareOpen && (
              <span className="share-menu" onMouseLeave={() => setShareOpen(false)}>
                <button onClick={() => void picture('copy')}>copy as picture</button>
                <button onClick={() => void picture('save')}>save as picture…</button>
              </span>
            )}
          </span>
          <button title="done" aria-label="done" onClick={(e) => {
            paperBurst(e.clientX, e.clientY);
            void api.done(note.id);
          }}>
            <svg viewBox="0 0 12 12"><path d="M2.5 6.5l2.3 2.3L9.5 3.5" /></svg>
          </button>
          <button title="tear up" aria-label="delete" onClick={() => void api.remove(note.id)}>
            <svg viewBox="0 0 12 12"><path d="M3 3l6 6M9 3l-6 6" /></svg>
          </button>
        </div>
        {editing ? (
          <textarea
            className={`hand edit sz-${size}`}
            style={{ height: boxH || undefined }}
            autoFocus
            onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                save();
              }
              if (e.key === 'Escape') {
                setText(note.text);
                setEditing(false);
              }
            }}
          />
        ) : (
          <h3 ref={title} className={`hand sz-${size}`}>{note.text}</h3>
        )}
        {!editing && <Extras note={note} />}
        <div className="t">
          {note.state === 'due' && <span className="due-tag">on your desk ·</span>}
          {when}
          {note.repeat.kind !== 'none' && <span className="rep">↻ repeat</span>}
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
  const ideas = STARTERS.filter((s) => !have.has(s.text.toLowerCase()));
  return (
    <>
      <ViewIntro
        title="habits"
        lead="little things that come back on their own: every few hours, daily, or on work days. when one lands on your desk, tick it off and that day gets a stamp."
        how={[
          ['add', 'new habit, or an idea below'],
          ['change', 'double-click a card, or ✎'],
          ['stop', '✕ on a card'],
        ]}
        action={
          <div className="vi-side">
            <Plant streak={Math.max(0, ...notes.map((n) => streak(n.doneDays, now)))} />
            <button className="nb sm" onClick={() => open({ repeat: { kind: 'interval', minutes: 120 }, workOnly: true })}><svg viewBox="0 0 12 12" className="nb-plus"><path d="M6 2.5v7M2.5 6h7" /></svg>new habit</button>
          </div>
        }
      />
      {notes.length === 0 ? (
        <div className="nothing">
          <Sticker name="water" size={54} rotate={-6} />
          no habits yet. one small one is plenty to start.
        </div>
      ) : (
        <motion.div className="habits" layout>
          <AnimatePresence>
            {notes.map((n) => (
              <HabitCard key={n.id} note={n} now={now} />
            ))}
          </AnimatePresence>
        </motion.div>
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

function HabitCard({ note, now }: { note: Note; now: Date }) {
  const { open } = useComposer();
  const week = lastWeek(note.doneDays, now);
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
          <button title="done for now" aria-label="done for now" onClick={(e) => {
            paperBurst(e.clientX, e.clientY);
            void api.done(note.id);
          }}>
            <svg viewBox="0 0 12 12"><path d="M2.5 6.5l2.3 2.3L9.5 3.5" /></svg>
          </button>
          <button title="stop this habit" aria-label="delete" onClick={() => void api.remove(note.id)}>
            <svg viewBox="0 0 12 12"><path d="M3 3l6 6M9 3l-6 6" /></svg>
          </button>
        </div>
        <h3 className="hand">{note.text}</h3>
        <div className="t">
          {describeRepeat(note.repeat, note.workOnly)}
          {next && ` · ${next}`}
        </div>
        <div className="week">
          {week.map((d, i) => (
            <span key={d.key} className={`${d.today ? 'today' : ''}${d.done ? ' done' : ''}`} title={d.key}>
              <i>{d.done && <Stamp size={24} angle={((note.look.tearSeed >> i) % 30) - 15} />}</i>
              {d.label}
            </span>
          ))}
        </div>
        <div className="line">{habitLine(note, now)}</div>
      </Paper>
    </motion.div>
  );
}

function Crumpled({ notes }: { notes: Note[] }) {
  return (
    <section>
      <ViewIntro
        title="crumpled"
        lead="notes you've finished, newest first. finished one too soon? un-crumple puts it back on your wall. habits don't end up here, they get a stamp instead."
        how={[
          ['crumple', '✓ on a note, or done on your desk'],
          ['bring back', 'un-crumple'],
        ]}
      />
      {notes.length === 0 ? (
        <div className="empty-doodle">
          <Sticker name="ghost-coffee" size={96} rotate={-4} />
          <span className="hand">nothing finished yet. the first one always feels good.</span>
        </div>
      ) : (
        <div className="bin">
          {notes.slice(0, 60).map((n) => (
            <motion.div className="bin-row" key={n.id} layout initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}>
              <div className="ball" />
              <span className="hand">{n.text}</span>
              <small>{new Date(n.doneAt!).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</small>
              <button onClick={() => void api.restore(n.id)}>un-crumple</button>
            </motion.div>
          ))}
        </div>
      )}
    </section>
  );
}

/** The top of Habits and Crumpled: what this is, and how to use it, in one glance. */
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

/**
 * The little line under Up Next. Kind, never pushy, and it fits the moment:
 * a slow morning, a clear desk, a pile on the desk, Friday afternoon, after hours.
 */
function vibeLine(now: Date, s: Settings, c: { dueNow: number; left: number; done: number }): string {
  const mins = now.getHours() * 60 + now.getMinutes();
  if (isQuietTime(now, s)) return 'rest counts too ☾';
  if (!isWorkTime(now, s) && mins >= s.workEndMin) return 'logging off is part of the job ☾';
  if (c.dueNow >= 2) return "one at a time. you've got this ✿";
  if (c.left === 0 && c.done > 0) return "desk's clear. nice work ✿";
  if (now.getDay() === 5 && now.getHours() >= 15) return 'almost the weekend ✿';
  if (mins < s.workStartMin + 90) return 'slow mornings count too ☼';
  return "no rush, you've got this ✿";
}
