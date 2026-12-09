'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { api, fmtTime, relative, useNotes, useNow, useSettings } from '@/lib/api';
import { Paper } from '@/components/Paper';
import { Shell, VIEW_HASH, viewFromHash, type View } from '@/components/Shell';
import { parseInput, pickColor } from '@shared/parse';
import { dayKey, streak } from '@shared/recur';
import { COLORS, type NoteColor, type Note, type Paper as PaperKind, type Settings } from '@shared/types';
import { describeRepeat, habitLine, lastWeek } from '@shared/habits';
import { firstDue, STARTERS } from '@shared/starters';
import { Stamp } from '@/components/Stamp';
import { PaperPicker } from '@/components/PaperPicker';
import { Masonry } from '@/components/Masonry';
import { ClockIcon, Popover, WhenPicker } from '@/components/When';
import { EMPTY_WHEN, describe, dueFrom, isPast, whenFromDate, type When } from '@shared/when';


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

  const todayCount = today.length + (upNext && upNext.dueAt && sameDay(new Date(upNext.dueAt), now) ? 1 : 0);

  // time-dependent text only after settings load in the browser (prerender has neither)
  if (!settings) return <Shell view={view} onView={setView}><main className="wall" /></Shell>;

  return (
    <Shell view={view} onView={setView}>
      <main className="wall">
        <header>
          <div>
            <h1>{greeting(settings.name, now)}</h1>
            <div className="sub">
              {todayCount} {todayCount === 1 ? 'thing' : 'things'} today · {doneToday} done ·{' '}
              {dueNow ? `${dueNow} waiting on your desk` : 'nothing overdue'}
            </div>
          </div>
          <div className="streaks">
            {habits.map(({ n, d }) => (
              <span className="pill" key={n.id}>
                <i style={{ background: `var(--${n.color})`, filter: 'saturate(1.6) brightness(.85)' }} />
                {n.text} <b>{d} days</b>
              </span>
            ))}
          </div>
        </header>

        <QuickAdd defaultPaper={settings.defaultPaper} recent={notes.map((n) => n.color)} />

        {view === 'crumpled' ? (
          <Crumpled notes={crumpled} />
        ) : (
          <section className="board">
            <div>
              <div className="label">UP NEXT</div>
              {upNext ? <UpNext note={upNext} now={now} /> : <div className="empty-hero">nothing scheduled.<br />enjoy the quiet.</div>}
              <div className="vibe">{now.getHours() >= 21 ? 'rest counts too.' : "no rush, you've got this ✿"}</div>
            </div>
            <div>
              {view === 'repeat' ? (
                <Habits notes={open.filter((n) => n.repeat.kind !== 'none')} now={now} settings={settings} />
              ) : (
                <>
                  <Section title="TODAY" notes={today} now={now} empty="that's all for today." />
                  <Section title="LATER" notes={later} now={now} empty="nothing later. clean slate." />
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
  );
}

function QuickAdd({ defaultPaper, recent }: { defaultPaper: PaperKind; recent: NoteColor[] }) {
  const [text, setText] = useState('');
  const [paper, setPaper] = useState<PaperKind>(defaultPaper);
  const [chosenColor, setChosenColor] = useState<NoteColor | null>(null); // null: pick one for me
  const color = chosenColor ?? pickColor(text, recent);
  const [when, setWhen] = useState<When>(EMPTY_WHEN);
  const [touched, setTouched] = useState(false); // picker wins over typed words once used
  const [open, setOpen] = useState(false);
  const now = useNow(15_000);
  const input = useRef<HTMLInputElement>(null);
  const parsed = useMemo(() => (text.trim() ? parseInput(text) : null), [text]);
  useEffect(() => setPaper(defaultPaper), [defaultPaper]);

  const dueAt = touched ? dueFrom(when, now) : parsed?.dueAt ?? null;
  const repeat = touched ? when.repeat : parsed?.repeat ?? { kind: 'none' as const };
  const past = touched && isPast(when, now);
  const whenLabel = touched ? describe(when, now) : parsed?.dueAt || parsed?.repeat.kind !== 'none' ? parsed?.summary : null;

  const toggle = () => {
    if (!open && !touched) setWhen(parsed ? whenFromDate(parsed.dueAt, parsed.repeat) : EMPTY_WHEN);
    setOpen((o) => !o);
  };

  const stick = async () => {
    if (!parsed || past) return;
    const due = touched ? dueFrom(when, new Date()) : parsed.dueAt;
    await api.createNote({
      text: parsed.title,
      dueAt: due?.toISOString() ?? null,
      repeat,
      paper,
      color,
      ...(touched && repeat.kind === 'interval' ? { workOnly: when.workOnly } : {}),
    });
    setText('');
    setWhen(EMPTY_WHEN);
    setTouched(false);
    setOpen(false);
    setChosenColor(null);
    input.current?.focus();
  };

  return (
    <>
      <div className="add">
        <input
          ref={input}
          value={text}
          placeholder="remind me to… “call mom at 7pm”"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void stick()}
        />
        <span className="anchor">
          <button className={`when-btn ${whenLabel ? 'set' : ''} ${open ? 'open' : ''}`} onClick={toggle} aria-expanded={open}>
            <ClockIcon />
            <span>{whenLabel ?? 'when?'}</span>
          </button>
          <Popover open={open} onClose={() => setOpen(false)} align="right" className="when-pop">
            <WhenPicker
              value={when}
              now={now}
              onChange={(w) => {
                setWhen(w);
                setTouched(true);
              }}
              onClear={() => {
                setWhen(EMPTY_WHEN);
                setTouched(false);
              }}
              onDone={() => {
                setOpen(false);
                input.current?.focus();
              }}
            />
          </Popover>
        </span>
        <div className="papers-slot">
          <PaperPicker value={paper} onChange={setPaper} stickyColor={color} />
          <AnimatePresence initial={false}>
            {paper === 'sticky' && (
              <motion.div
                className="colors"
                role="radiogroup"
                aria-label="sticky color"
                initial={{ width: 0, opacity: 0 }}
                animate={{ width: 'auto', opacity: 1 }}
                exit={{ width: 0, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 500, damping: 36 }}
              >
                {COLORS.map((c) => (
                  <button key={c} role="radio" aria-checked={color === c} aria-label={c} data-t={c} className={color === c ? 'on' : ''} style={{ background: `var(--${c})` }} onClick={() => setChosenColor(c)} />
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <button className="go" disabled={!parsed || past} onClick={() => void stick()}>
          Stick it
        </button>
      </div>
      <div className="hint">
        {parsed ? (
          <>
            <span>→ <b>{parsed.title}</b></span>
            <span>{dueAt ? (touched ? describe(when, now) : parsed.summary) : 'no time: it stays on your wall'}</span>
            {past && <span className="warn">pick a later time</span>}
          </>
        ) : (
          <>
            type it, or pick a time with <b>when?</b> · try <b>“water every 2h”</b> · <b>“call mom sun 7pm”</b>
          </>
        )}
      </div>
    </>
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
        <div className="count">
          {note.state === 'due' ? 'now' : big.n}
          {note.state !== 'due' && <small> {big.u}</small>}
        </div>
        <div className="bar"><i style={{ width: `${note.state === 'due' ? 100 : pct}%` }} /></div>
        <div className="t">
          <span className="live" /> {fmtTime(due)}
          {note.repeat.kind !== 'none' && <span className="rep">↻ repeat</span>}
        </div>
        <div className="acts">
          <button onClick={() => void api.snooze(note.id, 15)}>Snooze</button>
          <button className="p" onClick={() => void api.done(note.id)}>
            {note.state === 'due' ? 'Done' : 'Done early'}
          </button>
        </div>
      </Paper>
    </motion.div>
  );
}

function Section({ title, notes, now, empty }: { title: string; notes: Note[]; now: Date; empty: string }) {
  return (
    <>
      <div className="sec">{title}</div>
      {notes.length === 0 ? (
        <div className="nothing">{empty}</div>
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
  return (
    <div className={`wn ${editing ? 'editing' : ''}`}>
      <span className="wn-hint">{editing ? 'enter to save · esc to cancel' : 'double-click to edit'}</span>
      <Paper paper={note.paper} color={note.color} look={note.look} onDoubleClick={editing ? undefined : startEdit}>
        <div className="tools">
          {note.paper === 'sticky' && (
            <button title="change color" aria-label="change color" className="swatch" style={{ background: `var(--${nextColor})` }} onClick={() => void api.updateNote(note.id, { color: nextColor })} />
          )}
          <button title="done" aria-label="done" onClick={() => void api.done(note.id)}>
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
        <div className="t">
          {note.state === 'due' && <span className="due-tag">on your desk ·</span>}
          {when}
          {note.repeat.kind !== 'none' && <span className="rep">↻ repeat</span>}
        </div>
      </Paper>
    </div>
  );
}

/** Repeating notes as habits: what, how often, the last week in stamps, and one kind line. */
function Habits({ notes, now, settings }: { notes: Note[]; now: Date; settings: Settings }) {
  const have = new Set(notes.map((n) => n.text.toLowerCase()));
  const ideas = STARTERS.filter((s) => !have.has(s.text.toLowerCase()));
  return (
    <>
      <div className="sec">HABITS</div>
      {notes.length === 0 ? (
        <div className="nothing">no habits yet. try “water every 2h”, or pick one below.</div>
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
          <span className="k">add one</span>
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
      <Paper paper={note.paper} color={note.color} look={note.look} className="habit">
        <div className="tools">
          <button title="done for now" aria-label="done for now" onClick={() => void api.done(note.id)}>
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
      <div className="sec">CRUMPLED</div>
      {notes.length === 0 ? (
        <div className="nothing">no paper balls yet.</div>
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
