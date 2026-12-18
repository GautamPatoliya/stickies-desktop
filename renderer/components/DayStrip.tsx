'use client';

import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { api } from '@/lib/api';
import { useComposer } from '@/components/Composer';
import { timesOn } from '@shared/habits';
import { firstLine } from '@shared/lines';
import { dayKey } from '@shared/recur';
import { rhythm } from '@shared/sense';
import { fmtMinutes } from '@shared/when';
import type { Note, Settings } from '@shared/types';

const minsOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const snap = (m: number) => Math.round(m / 5) * 5;
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** How much is left of the work day, in words. */
function leftLabel(now: Date, s: Settings): string {
  const m = minsOf(now);
  if (!s.workingDays.includes(now.getDay())) return 'day off';
  if (m < s.workStartMin) return `starts at ${fmtMinutes(s.workStartMin)}`;
  const left = s.workEndMin - m;
  if (left <= 0) return 'work is done';
  return `${left >= 60 ? `${Math.floor(left / 60)}h ` : ''}${left % 60 ? `${left % 60}m ` : ''}of work left`;
}

/**
 * Today, as one strip of paper across the wall: what's finished is crumpled behind the red line, what's coming waits ahead.
 * Drag a note along it to move it, press an empty spot to write one for then. The pencil hills are when you usually get things done.
 */
export function DayStrip({ notes, now, settings }: { notes: Note[]; now: Date; settings: Settings }) {
  const { open } = useComposer();
  const box = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ id: string; m: number; moved: boolean } | null>(null);
  const at = minsOf(now);

  const ahead = notes.filter((n) => n.state !== 'done' && n.dueAt && (n.state === 'due' || sameDay(new Date(n.dueAt), now)));
  const behind = useMemo(() => {
    const key = dayKey(now);
    return notes.flatMap((n) =>
      n.repeat.kind === 'none'
        ? n.state === 'done' && n.doneAt && dayKey(new Date(n.doneAt)) === key
          ? [{ id: n.id, m: minsOf(new Date(n.doneAt)), color: n.color, text: firstLine(n.text), small: false }]
          : []
        : timesOn(n, key).map((d, i) => ({ id: `${n.id}-${i}`, m: minsOf(d), color: n.color, text: firstLine(n.text), small: true })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes, dayKey(now)]);
  const hills = useMemo(() => rhythm(notes, now, settings), [notes, dayKey(now), settings.learn, settings.learnFrom]); // eslint-disable-line react-hooks/exhaustive-deps

  // the strip covers the hours you're up, and stretches for anything outside them
  const dueMins = ahead.filter((n) => n.state !== 'due').map((n) => minsOf(new Date(n.dueAt!)));
  const quietAt = settings.quietStartMin > settings.quietEndMin ? settings.quietStartMin : 1440;
  const from = Math.floor(Math.min(settings.quietEndMin, settings.workStartMin, at, ...dueMins) / 60) * 60;
  const to = Math.min(1440, Math.ceil(Math.max(quietAt, settings.workEndMin, at + 1, ...dueMins) / 60) * 60);
  const span = Math.max(60, to - from);
  const pct = (m: number) => ((m - from) / span) * 100;
  const fromX = (x: number) => {
    const r = box.current!.getBoundingClientRect();
    return from + ((x - r.left) / r.width) * span;
  };
  const soonest = snap(at) + 5;
  const hours = Array.from({ length: Math.floor(span / 60) + 1 }, (_, i) => from + i * 60);
  const every = hours.length > 12 ? 2 : 1;

  // notes close together step down a lane, so none hides another
  const lanes: number[] = [];
  const placed = [...ahead]
    .map((n) => ({ n, m: drag?.id === n.id ? drag.m : n.state === 'due' ? at : minsOf(new Date(n.dueAt!)) }))
    .sort((a, b) => a.m - b.m)
    .map((p) => {
      let lane = lanes.findIndex((end) => p.m - end >= span * 0.026);
      if (lane < 0) lane = lanes.length < 3 ? lanes.length : lanes.indexOf(Math.min(...lanes));
      lanes[lane] = p.m;
      return { ...p, lane };
    });

  const move = (n: Note, m: number) => {
    const d = new Date(now);
    d.setHours(0, m, 0, 0);
    void api.updateNote(n.id, { dueAt: d.toISOString(), state: 'waiting', pin: null });
  };
  // a time that repeats every day belongs to every day: it's changed in the note, not nudged by accident here
  const loose = (n: Note) => n.repeat.kind === 'none' || n.repeat.kind === 'interval';

  const path = hills
    ? `M0 40 ${Array.from({ length: 41 }, (_, i) => {
        const bin = (from + (i / 40) * span) / 30 - 0.5;
        const a = Math.max(0, Math.min(47, Math.floor(bin)));
        const v = hills[a] + ((hills[Math.min(47, a + 1)] ?? 0) - hills[a]) * (bin - Math.floor(bin));
        return `L${(i * 25).toFixed(0)} ${(39 - v * 30).toFixed(1)}`;
      }).join(' ')} L1000 40Z`
    : null;

  return (
    <section className="ds" aria-label="today">
      <div
        className="ds-tape"
        ref={box}
        style={{ cursor: hover !== null ? 'copy' : 'default' }}
        onPointerMove={(e) => {
          const m = snap(fromX(e.clientX) / 3) * 3;
          setHover(!drag && e.target === e.currentTarget && m >= soonest && m < to ? m : null);
        }}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => {
          const m = snap(fromX(e.clientX) / 3) * 3;
          if (e.target === e.currentTarget && m >= soonest && m < to) open({ minutes: m });
        }}
      >
        {settings.workingDays.includes(now.getDay()) && <i className="ds-work" style={{ left: `${pct(settings.workStartMin)}%`, width: `${((settings.workEndMin - settings.workStartMin) / span) * 100}%` }} />}
        {path && (
          <svg className="ds-hills" viewBox="0 0 1000 40" preserveAspectRatio="none" aria-hidden>
            <path d={path} />
          </svg>
        )}
        {hours.map((h, i) => (
          <span key={h} className="ds-hour" style={{ left: `${pct(h)}%` }}>
            {i % every === 0 && i > 0 && i < hours.length - 1 && <b>{Math.floor(h / 60) % 12 || 12}{h === 720 ? ' pm' : ''}</b>}
          </span>
        ))}
        <i className="ds-past" style={{ width: `${pct(at)}%` }} />
        {behind.filter((b) => b.m >= from).map((b) => (
          <span key={b.id} className={`ds-done ${b.small ? 'small' : ''}`} title={`${b.text} · done ${fmtMinutes(b.m)}`} style={{ left: `${pct(b.m)}%`, background: `var(--${b.color})` }} />
        ))}
        <span className="ds-now" style={{ left: `${pct(at)}%` }}>
          <i />
        </span>
        <AnimatePresence>
          {hover !== null && (
            <motion.span key="ghost" className="ds-ghost" style={{ left: `${pct(hover)}%` }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }}>
              <em>+ {fmtMinutes(hover)}</em>
            </motion.span>
          )}
        </AnimatePresence>
        {placed.map(({ n, m, lane }) => {
          const held = drag?.id === n.id && drag.moved;
          return (
            <button
              key={n.id}
              className={`ds-note ${held ? 'held' : ''} ${n.state === 'due' ? 'due' : ''} ${loose(n) ? '' : 'fixed'} ${pct(m) > 82 ? 'flip' : ''}`}
              style={{ left: `${pct(m)}%`, top: 9 + lane * 13, background: n.paper === 'sticky' ? `var(--${n.color})` : '#fffdf6', ['--r' as string]: `${n.look.tilt * 2}deg` }}
              aria-label={`${firstLine(n.text)}, ${fmtMinutes(m)}`}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                setHover(null);
                setDrag({ id: n.id, m, moved: false });
              }}
              onPointerMove={(e) => {
                if (drag?.id !== n.id || !loose(n)) return;
                const to_ = Math.max(soonest, Math.min(to - 5, snap(fromX(e.clientX))));
                if (drag.moved || Math.abs(to_ - m) >= 10) setDrag({ id: n.id, m: to_, moved: true });
              }}
              onPointerUp={() => {
                const d = drag;
                setDrag(null);
                if (!d || d.id !== n.id) return;
                if (d.moved) move(n, d.m);
                else open({ note: n });
              }}
              onPointerCancel={() => setDrag(null)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  open({ note: n });
                } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && loose(n)) {
                  e.preventDefault();
                  move(n, Math.max(soonest, Math.min(to - 5, snap(m) + (e.key === 'ArrowRight' ? 15 : -15))));
                }
              }}
            >
              <em>
                <b>{n.state === 'due' && !held ? 'now' : fmtMinutes(m)}</b> {firstLine(n.text)}
              </em>
            </button>
          );
        })}
      </div>
      <span className="ds-left hand">{leftLabel(now, settings)}</span>
    </section>
  );
}
