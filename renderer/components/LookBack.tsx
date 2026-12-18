'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { dayAsText, doneCount, historyByDay, type Entry } from '@shared/history';
import { dayKey } from '@shared/recur';
import type { Note } from '@shared/types';
import { api, fmtTime } from '@/lib/api';
import { LinkChip } from './NoteExtras';
import { Stamp } from './Stamp';
import { Sticker } from './Stickers';
import { Mark, markKind } from './Tally';

const spring = { type: 'spring', stiffness: 420, damping: 34 } as const;
const LETTER = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const fromKey = (k: string) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const monthOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);

/** Where each ball sits in a day's little pile, from the first one up. */
const PILE = [[0, 0], [9, 0], [-9, 0], [4.5, -7.5], [-4.5, -7.5], [0, -15]];

/** A crumpled note, in its own colour. */
function Ball({ color, x, y, r }: { color: string; x: number; y: number; r: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${r})`}>
      <path d="M-4.6 -1.4 -2 -4.7 2.1 -4.5 4.8 -1.3 4.2 2.6 1 4.8 -3.1 4z" style={{ fill: `var(--${color})` }} />
      <path className="crease" d="M-2 -4.7 -.4 -.6 4.2 2.6" />
    </g>
  );
}

function dayTitle(key: string, now: Date): { name: string; date: string } {
  const d = fromKey(key);
  const diff = Math.round((+fromKey(dayKey(now)) - +d) / 86_400_000);
  const weekday = d.toLocaleDateString('en-IN', { weekday: 'long' }).toLowerCase();
  const date = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) }).toLowerCase();
  return diff === 0 ? { name: 'today', date: `${weekday}, ${date}` } : diff === 1 ? { name: 'yesterday', date: `${weekday}, ${date}` } : { name: weekday, date };
}

/** Everything that was finished, by day: a month of little paper piles, and the day you pick, opened out. */
export function LookBack({ notes, now }: { notes: Note[]; now: Date }) {
  const days = useMemo(() => historyByDay(notes), [notes]);
  const today = dayKey(now);
  const keys = useMemo(() => [...days.keys()].sort(), [days]);
  const [picked, setPicked] = useState<string | null>(null);
  // opens on today, or the last day something was finished
  const key = picked ?? (days.has(today) ? today : (keys.at(-1) ?? today));
  const [month, setMonth] = useState<Date | null>(null);
  const shownMonth = month ?? monthOf(fromKey(key));
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();

  const go = (k: string) => {
    setPicked(k);
    setMonth(null);
    setQ('');
  };
  const before = keys.filter((k) => k < key).at(-1);
  const after = keys.find((k) => k > key) ?? (key < today ? today : undefined);

  const found = useMemo(() => {
    if (!query) return [];
    const hit = (n: Note) => [n.text, n.link ?? '', ...(n.items ?? []).map((i) => i.text)].some((t) => t.toLowerCase().includes(query));
    return [...keys].reverse().flatMap((k) => {
      const list = days.get(k)!.filter((e) => hit(e.note));
      return list.length ? [{ k, list }] : [];
    });
  }, [query, keys, days]);

  if (!keys.length) {
    return (
      <div className="empty-doodle">
        <Sticker name="ghost-coffee" size={96} rotate={-4} />
        <span className="hand">nothing finished yet. the first one always feels good.</span>
      </div>
    );
  }

  return (
    <section className="lb">
      <div className="lb-side">
        <Month month={shownMonth} days={days} picked={key} today={today} onPick={go} onMonth={setMonth} first={keys[0]} />
        <label className="lb-find">
          <svg viewBox="0 0 16 16" aria-hidden><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5 14 14" /></svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setQ('')} placeholder="when did i finish…" aria-label="search finished notes" />
          {q && <button onClick={() => setQ('')} aria-label="clear search">clear</button>}
        </label>
      </div>

      <div className="lb-main">
        {query ? (
          <>
            <header className="lb-head">
              <h2 className="hand">{found.length ? `“${q.trim()}”` : 'nothing like that yet'}</h2>
              <p>{found.length ? `on ${found.length === 1 ? 'one day' : `${found.length} days`}, newest first` : 'try one word from the note.'}</p>
            </header>
            {found.slice(0, 60).map(({ k, list }) => {
              const t = dayTitle(k, now);
              return (
                <div className="lb-group" key={k}>
                  <button className="lb-jump" onClick={() => go(k)}>
                    <b className="hand">{t.name}</b> {t.date}
                  </button>
                  {list.map((e, i) => <Row key={`${e.note.id}${i}`} e={e} />)}
                </div>
              );
            })}
          </>
        ) : (
          <Day key={key} id={key} entries={days.get(key) ?? []} now={now} before={before} after={after} onGo={go} />
        )}
      </div>
    </section>
  );
}

function Month({ month, days, picked, today, onPick, onMonth, first }: { month: Date; days: Map<string, Entry[]>; picked: string; today: string; onPick: (k: string) => void; onMonth: (d: Date) => void; first: string }) {
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const lead = (month.getDay() + 6) % 7;
  const cells = Array.from({ length: count }, (_, i) => dayKey(new Date(month.getFullYear(), month.getMonth(), i + 1)));
  const total = cells.reduce((a, k) => a + doneCount(days.get(k)), 0);
  const shift = (n: number) => onMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  return (
    <div className="lb-cal">
      <div className="lb-cal-h">
        <button aria-label="month before" disabled={+month <= +monthOf(fromKey(first))} onClick={() => shift(-1)}>
          <svg viewBox="0 0 12 12"><path d="M7.5 2.5 4 6l3.5 3.5" /></svg>
        </button>
        <span className="hand">{month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }).toLowerCase()}</span>
        <button aria-label="month after" disabled={+month >= +monthOf(fromKey(today))} onClick={() => shift(1)}>
          <svg viewBox="0 0 12 12"><path d="M4.5 2.5 8 6 4.5 9.5" /></svg>
        </button>
      </div>
      <div className="lb-cal-g">
        {LETTER.map((l, i) => <i key={i}>{l}</i>)}
        {Array.from({ length: lead }, (_, i) => <span key={`l${i}`} />)}
        {cells.map((k) => {
          const list = days.get(k);
          // one ball per thing, in its colour; the pile tops out at six
          const balls = (list ?? []).filter((e) => e.kind !== 'stopped').flatMap((e) => Array.from({ length: Math.max(1, e.times.length) }, () => e.note.color)).slice(0, PILE.length);
          const n = doneCount(list);
          return (
            <button key={k} className={`${k === picked ? 'on' : ''} ${k === today ? 'today' : ''}`} disabled={k > today} onClick={() => onPick(k)} aria-label={`${k}, ${n} done`} title={n ? `${n} done` : undefined}>
              <b>{Number(k.slice(8))}</b>
              <svg viewBox="-16 -21 32 27" aria-hidden>
                {balls.map((c, i) => <Ball key={i} color={c} x={PILE[i][0]} y={PILE[i][1]} r={(i * 67 + Number(k.slice(8)) * 31) % 360} />)}
              </svg>
              {k === picked && <motion.em layoutId="lb-ring" transition={spring} />}
            </button>
          );
        })}
      </div>
      <p className="lb-total">{total ? `${total} ${total === 1 ? 'thing' : 'things'} done this month` : 'nothing finished this month'}</p>
    </div>
  );
}

function Day({ id, entries, now, before, after, onGo }: { id: string; entries: Entry[]; now: Date; before?: string; after?: string; onGo: (k: string) => void }) {
  const t = dayTitle(id, now);
  const n = doneCount(entries);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(dayAsText(id, entries));
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };
  const notes = entries.filter((e) => e.kind !== 'habit');
  const habits = entries.filter((e) => e.kind === 'habit');
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
      <header className="lb-head">
        <div>
          <h2 className="hand">{t.name}</h2>
          <p>
            {t.date}
            {n > 0 && ` · ${n} done`}
          </p>
        </div>
        <div className="lb-acts">
          {n > 0 && (
            <button className="btn" onClick={() => void copy()} title="copy this day as a list">
              <span aria-live="polite">{copied ? 'copied' : 'copy day'}</span>
              {copied && <Stamp size={15} angle={-10} press />}
            </button>
          )}
          <button className="lb-step" disabled={!before} onClick={() => before && onGo(before)} title="the day before" aria-label="earlier day">
            <svg viewBox="0 0 12 12"><path d="M7.5 2.5 4 6l3.5 3.5" /></svg>
          </button>
          <button className="lb-step" disabled={!after} onClick={() => after && onGo(after)} title="the day after" aria-label="later day">
            <svg viewBox="0 0 12 12"><path d="M4.5 2.5 8 6 4.5 9.5" /></svg>
          </button>
        </div>
      </header>
      {entries.length === 0 && <p className="lb-none hand">nothing finished this day.</p>}
      <div className="lb-list">
        <AnimatePresence initial={false}>
          {notes.map((e, i) => <Row key={`${e.note.id}${e.kind}`} e={e} i={i} />)}
        </AnimatePresence>
      </div>
      {habits.length > 0 && (
        <div className="lb-habits">
          <h3>habits</h3>
          {habits.map((e) => <Row key={e.note.id} e={e} />)}
        </div>
      )}
    </motion.div>
  );
}

function Row({ e, i = 0 }: { e: Entry; i?: number }) {
  const n = e.note;
  if (e.kind === 'habit') {
    return (
      <div className="lb-habit">
        <span className="hand">{n.text}</span>
        <span className="lb-marks" aria-label={`${Math.max(1, e.times.length)} times`}>
          {Array.from({ length: Math.min(10, Math.max(1, e.times.length)) }, (_, k) => <Mark key={k} kind={markKind(n)} full size={18} />)}
          {e.times.length > 10 && <b>×{e.times.length}</b>}
        </span>
        {e.times.length > 0 && <small>{e.times.length > 6 ? `${fmtTime(e.times[0])} to ${fmtTime(e.times.at(-1)!)}` : e.times.map(fmtTime).join(' · ')}</small>}
      </div>
    );
  }
  return (
    <motion.article className="lb-row" layout exit={{ opacity: 0, x: -24, transition: { duration: 0.2 } }} transition={spring}>
      <time>{e.times[0] && fmtTime(e.times[0])}</time>
      <div className="lb-slip" style={{ background: `var(--${n.color})`, rotate: `${i % 2 ? 0.35 : -0.35}deg` }}>
        {e.kind === 'stopped' && <small>habit put away</small>}
        <p className="hand">{n.text}</p>
        {!!n.items?.length && (
          <ul>
            {n.items.map((it, k) => <li key={k} className={it.done ? 'on' : ''}>{it.text}</li>)}
          </ul>
        )}
        {n.link && <LinkChip url={n.link} />}
      </div>
      <button className="lb-back" onClick={() => void api.restore(n.id)} title="put it back on your wall">
        {e.kind === 'stopped' ? 'start again' : 'un-crumple'}
      </button>
    </motion.article>
  );
}
