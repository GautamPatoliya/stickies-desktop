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
