'use client';

import { animate, motion, useMotionValue, useReducedMotion } from 'motion/react';
import { memo, useEffect, useRef, useState } from 'react';
import { fmtMinutes, parseClock } from '@shared/when';
import type { NoteColor } from '@shared/types';

/** Another note already on that day, shown on the tape so two things don't land at once. */
export interface TapeMark {
  minutes: number;
  color: NoteColor;
  text: string;
}
export interface DayHours {
  workStartMin: number;
  workEndMin: number;
  quietStartMin: number;
  quietEndMin: number;
}

const PX = 1.5; // one minute of tape
const STEP = 5;
const LAST = 1440 - STEP;
const clamp = (m: number) => Math.max(0, Math.min(LAST, m));
const snap = (m: number, to = STEP) => clamp(Math.round(m / to) * to);
const spans = (a: number, b: number) => (a <= b ? [[a, b]] : [[0, b], [a, 1440]]);

const TICKS = (() => {
  let small = '';
  let quarter = '';
  let hour = '';
  for (let m = 0; m <= 1440; m += STEP) {
    const d = `M${m * PX} 0v`;
    if (m % 60 === 0) hour += `${d}20`;
    else if (m % 15 === 0) quarter += `${d}13`;
    else small += `${d}7`;
  }
  return { small, quarter, hour };
})();

const hourName = (h: number) => (h % 24 === 0 ? '12 am' : h === 12 ? '12 pm' : String(h % 12));

const Printed = memo(function Printed({ hours }: { hours?: DayHours }) {
  return (
    <>
      {hours && spans(hours.quietStartMin, hours.quietEndMin).map(([a, b]) => <i key={`q${a}`} className="tt-quiet" style={{ left: a * PX, width: (b - a) * PX }} />)}
      {hours && spans(hours.workStartMin, hours.workEndMin).map(([a, b]) => <i key={`w${a}`} className="tt-work" style={{ left: a * PX, width: (b - a) * PX }} />)}
      <svg className="tt-ticks" width={1440 * PX + 1} height="20" aria-hidden>
        <path d={TICKS.small} opacity=".3" />
        <path d={TICKS.quarter} opacity=".5" />
        <path d={TICKS.hour} />
      </svg>
      {Array.from({ length: 25 }, (_, h) => (
        <b key={h} className={h % 12 === 0 ? 'big' : ''} style={{ left: h * 60 * PX }}>
          {hourName(h)}
        </b>
      ))}
    </>
  );
});

/**
 * Picking a time is pulling a tape measure of the day under a needle: drag it, flick it, click a spot,
 * or type the time. The strip below is the whole day, for big jumps. `value` is minutes after midnight.
 */
export function TimeTape({ value, onChange, hours, marks = [], nowMin, label = 'time' }: { value: number | null; onChange: (m: number) => void; hours?: DayHours; marks?: TapeMark[]; nowMin?: number; label?: string }) {
  const still = useReducedMotion();
  // no time yet: the tape rests near now, without claiming that's the time
  const rest = value ?? snap(nowMin ?? 9 * 60, 15);
  const x = useMotionValue(-rest * PX);
  const [at, setAt] = useState(rest);
  const held = useRef(false);
  const sent = useRef(value);
  const view = useRef<HTMLDivElement>(null);
  const day = useRef<HTMLDivElement>(null);

  const latest = useRef(onChange);
  latest.current = onChange;
  const send = (m: number) => {
    if (sent.current === m) return;
    sent.current = m;
    latest.current(m);
  };

  useEffect(
    () =>
      x.on('change', (v) => {
        const m = snap(-v / PX);
        setAt(m);
        if (held.current) send(m);
      }),
    [x],
  );
  // set from outside (a preset, the arrows, a typed time): the tape slides there
  useEffect(() => {
    sent.current = value;
    if (held.current) return;
    const to = -rest * PX;
    if (still) return x.set(to);
    const c = animate(x, to, { type: 'spring', stiffness: 210, damping: 28 });
    return () => c.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, still]);

  const jump = (m: number) => {
    held.current = false;
    onChange(clamp(m));
  };
  const onKey = (e: React.KeyboardEvent) => {
    const by = { ArrowRight: STEP, ArrowUp: STEP, ArrowLeft: -STEP, ArrowDown: -STEP, PageUp: 60, PageDown: -60 }[e.key];
    if (by === undefined) return;
    e.preventDefault();
    jump(rest + by);
  };
  const fromDay = (clientX: number) => {
    const r = day.current!.getBoundingClientRect();
    jump(snap(((clientX - r.left) / r.width) * 1440, 15));
  };

  // the written time: what the tape says, until you type over it
  const [typed, setTyped] = useState<string | null>(null);
  const shown = value === null && !held.current ? null : at;
  const bad = typed !== null && typed.trim() !== '' && parseClock(typed) === null;
  const commit = () => {
    const m = typed === null ? null : parseClock(typed);
    setTyped(null);
    if (m !== null) jump(m);
  };
  const [clock, half] = fmtMinutes(shown ?? rest).split(' ');

  return (
    <div className={`tt ${shown === null ? 'unset' : ''}`}>
      <div className="tt-top">
        <input
          className={`tt-time hand ${bad ? 'bad' : ''}`}
          style={{ width: `${Math.max(4, (typed ?? (shown === null ? '' : clock)).length) * 0.35 + 0.65}em` }}
          aria-label={`${label}, type a time`}
          value={typed ?? (shown === null ? '' : clock)}
          placeholder="–:––"
          inputMode="numeric"
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setTyped(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              commit();
              e.currentTarget.select();
            } else if (typed === null && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) onKey(e);
          }}
        />
        {shown !== null && (
          <button className="tt-half hand" title="switch am and pm" aria-label={`${half}, switch am and pm`} onClick={() => jump((rest + 720) % 1440)}>
            {half}
          </button>
        )}
        <span className="tt-tip">{shown === null ? 'slide the tape, or type a time' : 'slide, or type over it'}</span>
      </div>

      <div className="tt-view" ref={view} role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={LAST} aria-valuenow={rest} aria-valuetext={shown === null ? 'no time yet' : fmtMinutes(shown)} onKeyDown={onKey}>
        <motion.div
          className="tt-tape"
          style={{ x, width: 1440 * PX }}
          drag="x"
          dragConstraints={{ left: -LAST * PX, right: 0 }}
          dragElastic={0.06}
          dragTransition={{ power: still ? 0 : 0.28, timeConstant: 160, bounceStiffness: 320, bounceDamping: 34, modifyTarget: (t) => -snap(-t / PX) * PX }}
          onDragStart={() => {
            held.current = true;
          }}
          onDragTransitionEnd={() => {
            held.current = false;
          }}
          onTap={(_, info) => {
            const r = view.current!.getBoundingClientRect();
            jump(snap(-x.get() / PX + (info.point.x - window.scrollX - (r.left + r.width / 2)) / PX, 15));
          }}
        >
          <Printed hours={hours} />
          {marks.map((k, i) => (
            <span key={i} className="tt-mark" title={`${fmtMinutes(k.minutes)} · ${k.text}`} style={{ left: k.minutes * PX, background: `var(--${k.color})` }} />
          ))}
          {nowMin !== undefined && <span className="tt-nowline" style={{ left: nowMin * PX }} title="now" />}
        </motion.div>
        <span className="tt-needle" aria-hidden />
      </div>

      <div
        className="tt-day"
        ref={day}
        aria-hidden
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          fromDay(e.clientX);
        }}
        onPointerMove={(e) => e.buttons & 1 && fromDay(e.clientX)}
      >
        {hours && spans(hours.quietStartMin, hours.quietEndMin).map(([a, b]) => <i key={`q${a}`} className="tt-quiet" style={{ left: `${a / 14.4}%`, width: `${(b - a) / 14.4}%` }} />)}
        {hours && spans(hours.workStartMin, hours.workEndMin).map(([a, b]) => <i key={`w${a}`} className="tt-work" style={{ left: `${a / 14.4}%`, width: `${(b - a) / 14.4}%` }} />)}
        {marks.map((k, i) => (
          <i key={i} className="tt-dot" style={{ left: `${k.minutes / 14.4}%`, background: `var(--${k.color})` }} />
        ))}
        <span className="tt-here" style={{ left: `${at / 14.4}%` }} />
      </div>
    </div>
  );
}
