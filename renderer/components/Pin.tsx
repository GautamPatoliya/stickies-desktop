'use client';

import { useId } from 'react';

/**
 * A push pin pressed into the paper, seen from slightly above: a glossy domed head
 * lit from the top left, a darker skirt where it meets the needle, and a short steel
 * needle going into the paper. Its shadow falls down-right, like the tape's.
 */
export function Pin({ color, x, size = 26 }: { color: string; x: number; size?: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className="pin" viewBox="0 0 32 32" width={size} height={size} style={{ left: `${x}%` }} aria-hidden>
      <defs>
        <radialGradient id={`h${id}`} cx="36%" cy="30%" r="72%">
          <stop offset="0" stopColor="#fff" stopOpacity=".75" />
          <stop offset=".18" stopColor={color} stopOpacity=".95" />
          <stop offset=".62" stopColor={color} />
          <stop offset="1" stopColor="#000" stopOpacity=".55" />
        </radialGradient>
        <linearGradient id={`s${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="#000" stopOpacity=".35" />
          <stop offset=".45" stopColor="#fff" stopOpacity=".25" />
          <stop offset="1" stopColor="#000" stopOpacity=".45" />
        </linearGradient>
        <linearGradient id={`n${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="#8d8d8d" />
          <stop offset=".5" stopColor="#f2f2f2" />
          <stop offset="1" stopColor="#6c6c6c" />
        </linearGradient>
      </defs>
      {/* the hole and the needle's shadow on the paper */}
      <ellipse cx="18.6" cy="29.2" rx="3" ry="1.2" fill="rgba(40,25,10,.3)" />
      <circle cx="16.4" cy="28.6" r=".9" fill="rgba(40,25,10,.45)" />
      {/* needle */}
      <path d="M15.1 22 L16.9 22 L16.7 28.8 L16.1 28.8 Z" fill={`url(#n${id})`} />
      {/* skirt: the waist under the head */}
      <path d="M10.5 17.5 C10.5 21 12.8 23 16 23 C19.2 23 21.5 21 21.5 17.5 Z" fill={color} />
      <path d="M10.5 17.5 C10.5 21 12.8 23 16 23 C19.2 23 21.5 21 21.5 17.5 Z" fill={`url(#s${id})`} />
      {/* domed head */}
      <ellipse cx="16" cy="12" rx="10.5" ry="9.5" fill={color} />
      <ellipse cx="16" cy="12" rx="10.5" ry="9.5" fill={`url(#h${id})`} />
      <ellipse cx="16" cy="12" rx="10.5" ry="9.5" fill="none" stroke="rgba(0,0,0,.18)" strokeWidth=".8" />
      {/* the sharp highlight that makes it read as plastic */}
      <ellipse cx="12.2" cy="7.6" rx="3.4" ry="2" fill="#fff" opacity=".7" transform="rotate(-28 12.2 7.6)" />
      <circle cx="20.5" cy="15.5" r=".9" fill="#fff" opacity=".35" />
    </svg>
  );
}

/** A small steel binder clip gripping the top edge of the note. */
export function Clip({ x }: { x: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className="clip" viewBox="0 0 44 46" style={{ left: `${x}%` }} aria-hidden>
      <defs>
        <linearGradient id={`b${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#4a4642" />
          <stop offset=".35" stopColor="#2b2825" />
          <stop offset="1" stopColor="#1c1a18" />
        </linearGradient>
        <linearGradient id={`w${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="#9a9a98" />
          <stop offset=".35" stopColor="#f5f5f3" />
          <stop offset=".6" stopColor="#bdbdbb" />
          <stop offset="1" stopColor="#7d7d7b" />
        </linearGradient>
      </defs>
      {/* wire handles folded back over the top */}
      <path d="M12 26 L9 4 Q9 1.5 11.5 1.5 L32.5 1.5 Q35 1.5 35 4 L32 26" fill="none" stroke={`url(#w${id})`} strokeWidth="2.2" strokeLinejoin="round" />
      {/* black clip body */}
      <path d="M5 20 L39 20 L36 44 Q36 45 35 45 L9 45 Q8 45 8 44 Z" fill={`url(#b${id})`} />
      <path d="M5 20 L39 20 L38.6 23 L5.4 23 Z" fill="#fff" opacity=".14" />
      <path d="M8.5 41 L35.5 41" stroke="#000" strokeOpacity=".35" strokeWidth="1" />
      {/* wire loops at the body */}
      <ellipse cx="12" cy="24.5" rx="2.6" ry="2" fill="none" stroke={`url(#w${id})`} strokeWidth="1.6" />
      <ellipse cx="32" cy="24.5" rx="2.6" ry="2" fill="none" stroke={`url(#w${id})`} strokeWidth="1.6" />
    </svg>
  );
}
