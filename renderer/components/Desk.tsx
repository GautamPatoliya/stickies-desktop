'use client';

import { rng } from '@shared/look';
import type { Settings } from '@shared/types';

/**
 * Small things that live on the desk around the notes. None of them ask for
 * attention; they are there for whoever notices.
 */

function dayKeyNum(d: Date) {
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

/** Where the light is in the day, for the wall's faint tint. */
export function lightOf(now: Date): 'morning' | 'day' | 'golden' | 'evening' {
  const h = now.getHours() + now.getMinutes() / 60;
  if (h < 10.5) return 'morning';
  if (h < 16) return 'day';
  if (h < 18.5) return 'golden';
  return 'evening';
}

/** The work day as a little sun arc: the sun moves across while you work, a moon comes up after. */
export function DayArc({ now, settings }: { now: Date; settings: Settings }) {
  const mins = now.getHours() * 60 + now.getMinutes();
  const { workStartMin: a, workEndMin: b } = settings;
  const workday = settings.workingDays.includes(now.getDay());
  const t = Math.min(1, Math.max(0, (mins - a) / Math.max(1, b - a)));
  const after = !workday || mins >= b;
  const before = workday && mins < a;
  const ang = Math.PI * (1 - t);
  const cx = 40 + 32 * Math.cos(ang);
  const cy = 38 - 30 * Math.sin(ang);
  const left = b - mins;
  const label = !workday
    ? 'day off'
    : before
      ? 'not started yet'
      : after
        ? "day's done"
        : left <= 30
          ? 'almost there'
          : `${Math.floor(left / 60) ? `${Math.floor(left / 60)}h ` : ''}${left % 60}m to go`;
  return (
    <div className="day-arc" title="your work day">
      <svg viewBox="0 0 80 44" aria-hidden>
        <path className="track" d="M8 38 A32 30 0 0 1 72 38" />
        {!before && !after && <path className="done" d="M8 38 A32 30 0 0 1 72 38" pathLength={1} style={{ strokeDasharray: `${t} 1` }} />}
        <path className="ground" d="M2 38.5h76" />
        {after ? (
          <path className="moon" d="M44 14a8 8 0 1 0 8 10 6.4 6.4 0 1 1-8-10z" />
        ) : (
          <g className="sun" transform={`translate(${before ? 8 : cx} ${before ? 36 : cy})`}>
            <g className="rays">
              {[0, 45, 90, 135, 180, 225, 270, 315].map((r) => (
                <path key={r} d="M0 -7.5v-2.5" transform={`rotate(${r})`} />
              ))}
              <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="40s" repeatCount="indefinite" />
            </g>
            <circle r="4.6" />
          </g>
        )}
      </svg>
      <span className="hand">{label}</span>
    </div>
  );
}

/** A faint coffee ring left on the desk. It moves a little each day, like a real one would. */
export function CoffeeRing({ now }: { now: Date }) {
  const r = rng(dayKeyNum(now));
  const right = 3 + r() * 14;
  const bottom = 4 + r() * 22;
  const rot = r() * 360;
  // a ring is never a perfect line: vary the width around it, and leave a gap where the cup lifted
  const gap = 0.12 + r() * 0.1;
  return (
    <svg className="coffee" viewBox="0 0 120 120" style={{ right: `${right}%`, bottom: `${bottom}%`, transform: `rotate(${rot}deg)` }} aria-hidden>
      <circle cx="60" cy="60" r="44" pathLength={1} style={{ strokeDasharray: `${1 - gap} ${gap}` }} />
      <circle cx="60" cy="60" r="41.5" className="inner" pathLength={1} style={{ strokeDasharray: `${0.5 - gap / 2} ${0.08} ${0.4} 0.02` }} />
      <circle cx="60" cy="60" r="38" className="wash" />
    </svg>
  );
}

/** A pencil resting on the desk, half under the up-next note. Its tip is a little worn. */
export function Pencil() {
  return (
    <svg className="pencil" viewBox="0 0 220 22" aria-hidden>
      <defs>
        <linearGradient id="pc-body" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#f3c74f" />
          <stop offset=".45" stopColor="#e7b23a" />
          <stop offset=".5" stopColor="#d49d2b" />
          <stop offset="1" stopColor="#b98522" />
        </linearGradient>
        <linearGradient id="pc-ferrule" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#e3e2dc" />
          <stop offset=".5" stopColor="#a9a79f" />
          <stop offset="1" stopColor="#8b8981" />
        </linearGradient>
      </defs>
      <ellipse cx="112" cy="19" rx="104" ry="2.4" fill="rgba(40,25,10,.16)" />
      <rect x="8" y="4" width="16" height="12" rx="3" fill="#e79a9a" />
      <rect x="22" y="4" width="14" height="12" fill="url(#pc-ferrule)" />
      <path d="M25 4v12M29 4v12M33 4v12" stroke="rgba(0,0,0,.18)" />
      <rect x="36" y="4" width="144" height="12" fill="url(#pc-body)" />
      <path d="M180 4 L204 10 L180 16 Z" fill="#e9cfa5" />
      <path d="M197 8.2 L206 10 L197 11.8 Z" fill="#3a3632" />
      <text x="60" y="12.6" fontFamily="DM Sans" fontSize="6.2" fontWeight="700" fill="rgba(60,40,10,.45)" letterSpacing=".6">HB</text>
    </svg>
  );
}

/** Waiting for days: the corner starts to lift, like a note that has been up a while. */
export function Curl() {
  return <span className="curl" aria-hidden />;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** A tear-off desk calendar. The stubs of torn pages stay at the top, like on a real one. */
export function TearCalendar({ now }: { now: Date }) {
  const r = rng(dayKeyNum(now) + 7);
  return (
    <div className="tear-cal" title={now.toDateString()}>
      <div className="tc-rings">
        <i /><i />
      </div>
      <div className="tc-stubs" aria-hidden>
        {[0, 1].map((k) => (
          <svg key={k} viewBox="0 0 60 5" preserveAspectRatio="none">
            <path d={`M0 0H60V${(2 + r() * 2).toFixed(1)}${Array.from({ length: 12 }, (_, i) => `L${60 - i * 5} ${(1 + r() * 3).toFixed(1)}`).join('')}L0 ${(1 + r() * 3).toFixed(1)}Z`} />
          </svg>
        ))}
      </div>
      <div className="tc-page">
        <b>{MONTHS[now.getMonth()]}</b>
        <span className="tc-num">{now.getDate()}</span>
        <span className="tc-day hand">{DAYS[now.getDay()]}</span>
      </div>
    </div>
  );
}

/**
 * A mug of tea. It steams in the morning and after lunch; click it for a fresh cup.
 * Nothing else happens, it's just nice.
 */
export function Mug({ now, onRefill, fresh }: { now: Date; onRefill: () => void; fresh: boolean }) {
  const h = now.getHours();
  const hot = fresh || h < 11 || (h >= 14 && h < 15) || (h >= 16 && h < 17);
  return (
    <button className={`mug ${hot ? 'hot' : ''}`} onClick={onRefill} title={hot ? 'still warm' : 'gone cold. click for a fresh one'} aria-label="tea mug">
      <svg viewBox="0 0 64 70" aria-hidden>
        <g className="steam">
          <path d="M22 24c-4-5 4-8 0-13s3-8 1-11" />
          <path d="M32 26c-4-6 5-9 1-15s3-7 1-10" />
          <path d="M42 24c-4-5 4-8 0-13" />
        </g>
        <ellipse cx="32" cy="66" rx="24" ry="3" fill="rgba(40,25,10,.16)" />
        <path d="M48 38c9-1 12 3 11 8s-5 9-12 9" fill="none" stroke="#e9e2d4" strokeWidth="5" />
        <path d="M48 38c9-1 12 3 11 8s-5 9-12 9" fill="none" stroke="rgba(0,0,0,.12)" strokeWidth="5.5" strokeDasharray="0 0" opacity=".35" />
        <path d="M10 30h44l-3 30c0 3-3 5-6 5H19c-3 0-6-2-6-5z" fill="#f4efe4" />
        <path d="M10 30h44l-.6 6H10.6z" fill="rgba(0,0,0,.05)" />
        <path d="M11.5 44h41l-.5 6h-40z" fill="#c9785a" opacity=".85" />
        <path d="M16 32 L19 60" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity=".7" />
        <ellipse cx="32" cy="30" rx="22" ry="3.6" fill="#e8e0cf" />
        <ellipse cx="32" cy="30.6" rx="19.5" ry="2.6" fill={hot ? '#a8743f' : '#8c6a45'} />
        <path d="M10 30h44l-3 30c0 3-3 5-6 5H19c-3 0-6-2-6-5z" fill="none" stroke="rgba(60,40,20,.25)" strokeWidth=".8" />
      </svg>
    </button>
  );
}

/** A little plant that grows a leaf for every day of your best habit streak (it keeps the leaves). */
export function Plant({ streak }: { streak: number }) {
  const leaves = Math.max(2, Math.min(9, streak + 1));
  const L = Array.from({ length: leaves }, (_, i) => {
    const side = i % 2 ? 1 : -1;
    const y = 44 - i * 4.2;
    const len = 9 + Math.min(i, 4) * 1.4 - (i > 6 ? 2 : 0);
    return { side, y, len, rot: side * (38 - i * 2) };
  });
  return (
    <div className="plant" title={streak >= 2 ? `grows with your habits · ${streak} days in a row` : 'grows with your habits'}>
      <svg viewBox="0 0 60 84" aria-hidden>
        <ellipse cx="30" cy="81" rx="20" ry="2.6" fill="rgba(40,25,10,.16)" />
        <path className="stem" d={`M30 58 C29 ${50 - leaves * 2} 31 ${44 - leaves * 3} 30 ${40 - leaves * 4}`} />
        {L.map((l, i) => (
          <path
            key={i}
            className="leaf"
            style={{ animationDelay: `${0.25 + i * 0.07}s` }}
            transform={`translate(30 ${l.y}) rotate(${l.rot})`}
            d={`M0 0 C${l.side * 3} -${l.len * 0.5} ${l.side * l.len * 0.5} -${l.len} 0 -${l.len} C-${l.side * l.len * 0.2} -${l.len * 0.6} -${l.side * 1} -${l.len * 0.3} 0 0Z`}
          />
        ))}
        <path d="M14 58h32l-3 20c0 2-2 3-4 3H21c-2 0-4-1-4-3z" fill="#c57a52" />
        <path d="M12 56h36v5H12z" fill="#b5694a" />
        <path d="M17 61 L19 77" stroke="#fff" strokeWidth="1.6" opacity=".3" strokeLinecap="round" />
        <ellipse cx="30" cy="56.3" rx="16" ry="1.6" fill="#5b4330" />
      </svg>
    </div>
  );
}

/** A small slip that shows up on Friday afternoon and the weekend: what this week added up to. */
export function WeekSlip({ done, habitDays, now }: { done: number; habitDays: number; now: Date }) {
  const day = now.getDay();
  if (!((day === 5 && now.getHours() >= 14) || day === 6 || day === 0)) return null;
  if (done + habitDays === 0) return null;
  return (
    <div className="week-slip">
      <div className="ws-head">this week</div>
      <div className="ws-row"><span>things done</span><b>{done}</b></div>
      <div className="ws-row"><span>habit days kept</span><b>{habitDays}</b></div>
      <div className="ws-line" />
      <div className="ws-foot hand">{done >= 15 ? 'a big week. rest well.' : done >= 5 ? 'a good week.' : 'every bit counts.'}</div>
    </div>
  );
}

const DOODLES = [
  // star
  'M20 4l4.5 10 10.5 1-8 7 2.5 10.5L20 27l-9.5 5.5L13 22 5 15l10.5-1z',
  // spiral
  'M20 18c0-2 3-2 3 0 0 4-6 4-6 0 0-6 9-6 9 0 0 8-12 8-12 0 0-10 15-10 15 0',
  // cloud
  'M8 26c-5 0-5-8 1-8 0-6 9-8 11-2 2-4 9-3 9 3 5 0 5 7 0 7z',
  // little arrow and loop
  'M4 24c8 2 10-12 18-8s-2 12-4 6 10-10 18-6m0 0l-4-3m4 3l-3 4',
  // a tiny house
  'M8 30V18l12-10 12 10v12zM16 30v-7h8v7',
  // sunburst scribble
  'M20 12v-6M20 34v-6M8 20H2M38 20h-6M11 11 7 7M33 33l-4-4M11 29l-4 4M33 7l-4 4M20 26a6 6 0 1 0 0-12 6 6 0 0 0 0 12z',
];

/** One pen doodle in the margin, different each day, drawn in as if someone was thinking on the phone. */
export function MarginDoodle({ now }: { now: Date }) {
  const r = rng(dayKeyNum(now) + 31);
  const d = DOODLES[Math.floor(r() * DOODLES.length)];
  return (
    <svg className="doodle" viewBox="0 0 40 40" style={{ transform: `rotate(${(r() * 30 - 15).toFixed(0)}deg)`, left: `${(34 + r() * 22).toFixed(1)}%` }} aria-hidden>
      <path d={d} pathLength={1} />
    </svg>
  );
}

/** Little bits of paper that jump off a note when it's done. */
export function paperBurst(x: number, y: number) {
  if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#f7e27c', '#f9c3a0', '#b8e5c8', '#d6c8f5', '#bfe0f7', '#f6bcd5', '#fffaf0'];
  for (let i = 0; i < 14; i++) {
    const el = document.createElement('i');
    el.className = 'bit';
    const round = Math.random() < 0.35;
    const size = 4 + Math.random() * 5;
    el.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${round ? size : size * 0.7}px;background:${colors[i % colors.length]};border-radius:${round ? '50%' : '1px'}`;
    document.body.appendChild(el);
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
    const v = 50 + Math.random() * 70;
    const dx = Math.cos(a) * v;
    const dy = Math.sin(a) * v;
    const spin = (Math.random() - 0.5) * 720;
    el.animate(
      [
        { transform: 'translate(-50%,-50%) rotate(0deg)', opacity: 1 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${spin / 2}deg)`, opacity: 1, offset: 0.4 },
        { transform: `translate(calc(-50% + ${dx * 1.3}px), calc(-50% + ${dy + 120}px)) rotate(${spin}deg)`, opacity: 0 },
      ],
      { duration: 900 + Math.random() * 400, easing: 'cubic-bezier(.2,.7,.4,1)' },
    ).onfinish = () => el.remove();
  }
}
