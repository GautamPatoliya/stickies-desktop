'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { addDays, describe, fmtMinutes, isPast, midnight, type When } from '@shared/when';
import type { Repeat } from '@shared/types';

const spring = { type: 'spring', stiffness: 520, damping: 34 } as const;
const WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/* ---------------- popover ---------------- */

/**
 * A paper card that drops from its anchor (the element wrapping the trigger).
 * Rendered into <body> with fixed position, so no clipped or transformed parent can cut it off;
 * flips above the trigger when there's no room below. Closes on outside click and Escape.
 */
export function Popover({ open, onClose, children, align = 'left', className = '' }: { open: boolean; onClose: () => void; children: ReactNode; align?: 'left' | 'right'; className?: string }) {
  const marker = useRef<HTMLSpanElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left?: number; right?: number; up: boolean } | null>(null);

  useLayoutEffect(() => {
    if (!open) return setPos(null);
    const place = () => {
      const a = marker.current?.parentElement?.getBoundingClientRect();
      if (!a) return;
      const h = card.current?.offsetHeight ?? 0;
      const up = a.bottom + 10 + h > window.innerHeight - 8 && a.top - 10 - h > 8;
      const top = up ? a.top - 10 - h : a.bottom + 10;
      setPos(align === 'right' ? { top, right: Math.max(8, window.innerWidth - a.right), up } : { top, left: Math.max(8, a.left), up });
    };
    place();
    const raf = requestAnimationFrame(place); // again once the card has its real height
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (marker.current?.parentElement?.contains(t) || card.current?.contains(t)) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [open, onClose]);

  return (
    <>
      <span ref={marker} hidden />
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={card}
                className={`popover ${align} ${pos?.up ? 'up' : ''} ${className}`}
                style={{ top: pos?.top ?? -9999, left: pos?.left, right: pos?.right, visibility: pos ? 'visible' : 'hidden' }}
                initial={{ opacity: 0, y: -8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.12 } }}
                transition={spring}
              >
                {children}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}

/* ---------------- segmented ---------------- */

export function Seg<T extends string>({ options, value, onChange, size = 'md' }: { options: { v: T; label: string }[]; value: T; onChange: (v: T) => void; size?: 'sm' | 'md' }) {
  const id = useId();
  return (
    <div className={`seg ${size}`} role="radiogroup">
      {options.map((o) => (
        <button key={o.v} role="radio" aria-checked={value === o.v} className={value === o.v ? 'on' : ''} onClick={() => onChange(o.v)}>
          {value === o.v && <motion.i layoutId={`seg-${id}`} transition={spring} />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/* ---------------- time ---------------- */

/** Hours, minutes and am/pm as big touch targets. `value` is minutes after midnight. */
export function TimeGrid({ value, onChange }: { value: number | null; onChange: (m: number) => void }) {
  const v = value ?? 9 * 60;
  const h24 = Math.floor(v / 60);
  const m = v % 60;
  const pm = h24 >= 12;
  const h12 = h24 % 12 || 12;
  const set = (h: number, mm: number) => onChange((((h % 24) + 24) % 24) * 60 + mm);
  const nudge = (d: number) => onChange((v + d + 1440) % 1440);
  return (
    <div className="tgrid">
      <div className="hours">
        {[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h) => (
          <button key={h} className={value !== null && h12 === h ? 'on' : ''} onClick={() => set((h % 12) + (pm ? 12 : 0), m)}>
            {h}
          </button>
        ))}
      </div>
      <div className="side">
        <Seg size="sm" options={[{ v: 'am', label: 'am' }, { v: 'pm', label: 'pm' }]} value={pm ? 'pm' : 'am'} onChange={(x) => set((h24 % 12) + (x === 'pm' ? 12 : 0), m)} />
        <div className="mins">
          {[0, 15, 30, 45].map((mm) => (
            <button key={mm} className={value !== null && m === mm ? 'on' : ''} onClick={() => set(h24, mm)}>
              :{String(mm).padStart(2, '0')}
            </button>
          ))}
        </div>
        <div className="nudge">
          <button onClick={() => nudge(-5)} aria-label="5 minutes earlier">−5</button>
          <span className="hand">{value === null ? '–' : fmtMinutes(v)}</span>
          <button onClick={() => nudge(5)} aria-label="5 minutes later">+5</button>
        </div>
      </div>
    </div>
  );
}

const ClockIcon = () => (
  <svg viewBox="0 0 24 24" className="ico">
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </svg>
);

/** A time you can click (opens the grid) or nudge with ↑ ↓ (15 min). Replaces <input type="time">. */
export function TimeField({ value, onChange, variant = 'box', align = 'left', label }: { value: number; onChange: (m: number) => void; variant?: 'box' | 'hand'; align?: 'left' | 'right'; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="anchor">
      <button
        className={`tfield ${variant} ${open ? 'open' : ''}`}
        aria-label={label ? `${label}: ${fmtMinutes(value)}` : fmtMinutes(value)}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            onChange((value + (e.key === 'ArrowUp' ? 15 : -15) + 1440) % 1440);
          }
        }}
      >
        {variant === 'box' && <ClockIcon />}
        <motion.span key={value} initial={{ y: 4, opacity: 0.4 }} animate={{ y: 0, opacity: 1 }} transition={spring}>
          {fmtMinutes(value)}
        </motion.span>
      </button>
      <Popover open={open} onClose={() => setOpen(false)} align={align}>
        <TimeGrid value={value} onChange={onChange} />
      </Popover>
    </span>
  );
}

/* ---------------- calendar ---------------- */

function Calendar({ value, onChange, now }: { value: Date | null; onChange: (d: Date) => void; now: Date }) {
  const today = midnight(now);
  const [month, setMonth] = useState(() => {
    const b = value ?? today;
    return new Date(b.getFullYear(), b.getMonth(), 1);
  });
  const lead = (month.getDay() + 6) % 7; // weeks start monday
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1))];
  const canBack = month > new Date(today.getFullYear(), today.getMonth(), 1);
  return (
    <motion.div className="cal" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring}>
      <div className="cal-h">
        <button disabled={!canBack} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="previous month">‹</button>
        <span className="hand">{month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }).toLowerCase()}</span>
        <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="next month">›</button>
      </div>
      <div className="cal-g">
        {WEEK_ORDER.map((d) => (
          <i key={d}>{LETTER[d]}</i>
        ))}
        {cells.map((d, i) =>
          d ? (
            <button key={i} disabled={d < today} className={`${+d === +today ? 'today' : ''} ${value && +d === +value ? 'on' : ''}`} onClick={() => onChange(d)}>
              {d.getDate()}
            </button>
          ) : (
            <span key={i} />
          ),
        )}
      </div>
    </motion.div>
  );
}

/* ---------------- the picker ---------------- */

type RepeatKind = Repeat['kind'];
const REPEATS: { v: RepeatKind; label: string }[] = [
  { v: 'none', label: 'once' },
  { v: 'daily', label: 'daily' },
  { v: 'workdays', label: 'work days' },
  { v: 'weekly', label: 'weekly' },
  { v: 'interval', label: 'every few hours' },
];
const INTERVALS = [30, 60, 120, 180];

export function WhenPicker({ value: w, onChange, now, onDone, onClear, bare = false }: { value: When; onChange: (w: When) => void; now: Date; onDone?: () => void; onClear?: () => void; bare?: boolean }) {
  const today = midnight(now);
  const [cal, setCal] = useState(() => !!w.day && (+w.day - +today) / 86_400_000 > 6);
  const strip = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const offStrip = w.day && !strip.some((d) => +d === +w.day!);
  const past = isPast(w, now);

  const setRepeat = (k: RepeatKind) => {
    let repeat: Repeat;
    if (k === 'interval') repeat = { kind: 'interval', minutes: w.repeat.kind === 'interval' ? w.repeat.minutes : 60 };
    else if (k === 'weekly') repeat = { kind: 'weekly', days: [(w.day ?? now).getDay()] };
    else repeat = { kind: k } as Repeat;
    // repeating notes need a time of day; give them a sensible one
    const minutes = k !== 'none' && k !== 'interval' && w.minutes === null ? 9 * 60 : w.minutes;
    onChange({ ...w, repeat, minutes, day: k === 'none' || k === 'interval' ? w.day : null });
  };
  const inMin = (mins: number) => {
    const d = new Date(+now + mins * 60_000);
    onChange({ ...w, day: midnight(d), minutes: d.getHours() * 60 + d.getMinutes(), repeat: w.repeat.kind === 'none' ? w.repeat : { kind: 'none' } });
  };
  const presets: { label: string; on: () => void }[] = [
    { label: 'in 15 min', on: () => inMin(15) },
    { label: 'in 1 hour', on: () => inMin(60) },
    { label: 'morning · 9', on: () => onChange({ ...w, minutes: 9 * 60 }) },
    { label: 'lunch · 1', on: () => onChange({ ...w, minutes: 13 * 60 }) },
    { label: 'evening · 6', on: () => onChange({ ...w, minutes: 18 * 60 }) },
  ];
  const showDay = w.repeat.kind === 'none' || w.repeat.kind === 'interval';

  return (
    <div className="when">
      <AnimatePresence initial={false}>
        {showDay && (
          <motion.section key="day" className="when-sec" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring}>
            <div className="lbl">day</div>
            <div className="strip">
              {strip.map((d, i) => {
                const on = w.day ? +w.day === +d : false;
                return (
                  <button key={i} className={`dcell ${on ? 'on' : ''}`} onClick={() => onChange({ ...w, day: on ? null : d })}>
                    <small>{i === 0 ? 'today' : i === 1 ? 'tmrw' : WD[d.getDay()]}</small>
                    <b>{d.getDate()}</b>
                    {on && <motion.i layoutId="dcell-on" transition={spring} />}
                  </button>
                );
              })}
              <button className={`dcell more ${cal || offStrip ? 'on' : ''}`} onClick={() => setCal((c) => !c)} aria-label="pick a date">
                <small>{offStrip ? WD[w.day!.getDay()] : 'date'}</small>
                <b>{offStrip ? w.day!.getDate() : '…'}</b>
              </button>
            </div>
            <AnimatePresence>{cal && <Calendar value={w.day} now={now} onChange={(d) => onChange({ ...w, day: d })} />}</AnimatePresence>
          </motion.section>
        )}
      </AnimatePresence>

      <section className="when-sec">
        <div className="lbl">time</div>
        <div className="presets">
          {presets.map((p) => (
            <button key={p.label} className="chip" onClick={p.on}>
              {p.label}
            </button>
          ))}
        </div>
        <TimeGrid value={w.minutes} onChange={(m) => onChange({ ...w, minutes: m })} />
      </section>

      <section className="when-sec">
        <div className="lbl">repeat</div>
        <Seg options={REPEATS} value={w.repeat.kind} onChange={setRepeat} />
        <AnimatePresence initial={false} mode="popLayout">
          {w.repeat.kind === 'weekly' && (
            <motion.div key="wk" className="sub days" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring}>
              {WEEK_ORDER.map((d) => {
                const days = (w.repeat as { days: number[] }).days;
                const on = days.includes(d);
                return (
                  <button key={d} className={on ? 'on' : ''} onClick={() => {
                    const next = on ? days.filter((x) => x !== d) : [...days, d];
                    if (next.length) onChange({ ...w, repeat: { kind: 'weekly', days: next } });
                  }}>
                    {LETTER[d]}
                  </button>
                );
              })}
            </motion.div>
          )}
          {w.repeat.kind === 'interval' && (
            <motion.div key="iv" className="sub iv" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring}>
              <Seg size="sm" options={INTERVALS.map((m) => ({ v: String(m), label: m < 60 ? `${m} min` : `${m / 60} h` }))} value={String((w.repeat as { minutes: number }).minutes)} onChange={(m) => onChange({ ...w, repeat: { kind: 'interval', minutes: Number(m) } })} />
              <button className={`tg ${w.workOnly ? 'on' : ''}`} role="switch" aria-checked={w.workOnly} onClick={() => onChange({ ...w, workOnly: !w.workOnly })}>
                <i />
                <small>only in work hours</small>
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {!bare && (
      <footer>
        <div className="sum">
          <motion.span key={describe(w, now)} className="hand" initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
            {describe(w, now)}
          </motion.span>
          {past && <em>that time has already gone by today</em>}
        </div>
        <button className="btn ghost" onClick={onClear}>clear</button>
        <button className="btn p" disabled={past} onClick={onDone}>set</button>
      </footer>
      )}
    </div>
  );
}

export { ClockIcon };
