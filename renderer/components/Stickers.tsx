'use client';

import type { CSSProperties, ReactNode } from 'react';
import type { StickerName } from '@shared/stickers';

/**
 * Our sticker set. Hand-drawn in ink with flat warm fills, cut out with a white
 * border and a soft shadow, like the vinyl stickers people put on laptops and bottles.
 *
 * Every sticker is drawn once; the white die-cut edge is the same drawing again,
 * underneath, with a thick white stroke (see .stk-die in globals.css).
 */

const INK = '#2b2620';
const ink = { stroke: INK, strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function Face({ x, y, gap = 16, sleepy = false, blush = true }: { x: number; y: number; gap?: number; sleepy?: boolean; blush?: boolean }) {
  return (
    <g>
      {sleepy ? (
        <>
          <path d={`M${x - gap / 2 - 4} ${y} q4 3.5 8 0`} fill="none" {...ink} strokeWidth={2.6} />
          <path d={`M${x + gap / 2 - 4} ${y} q4 3.5 8 0`} fill="none" {...ink} strokeWidth={2.6} />
        </>
      ) : (
        <>
          <ellipse cx={x - gap / 2} cy={y} rx="3.1" ry="4.4" fill={INK} />
          <ellipse cx={x + gap / 2} cy={y} rx="3.1" ry="4.4" fill={INK} />
          <circle cx={x - gap / 2 + 1} cy={y - 1.6} r="1" fill="#fff" />
          <circle cx={x + gap / 2 + 1} cy={y - 1.6} r="1" fill="#fff" />
        </>
      )}
      {blush && (
        <>
          <ellipse cx={x - gap / 2 - 5} cy={y + 7} rx="4" ry="2.3" fill="#f2a1a1" opacity=".75" />
          <ellipse cx={x + gap / 2 + 5} cy={y + 7} rx="4" ry="2.3" fill="#f2a1a1" opacity=".75" />
        </>
      )}
      <path d={`M${x - 3} ${y + 6} q3 3 6 0`} fill="none" {...ink} strokeWidth={2.2} />
    </g>
  );
}

/** The mascot: a sticky note that decided to be a ghost. */
function GhostBody({ color = '#f7e27c' }: { color?: string }) {
  return (
    <g>
      <path d="M24 30 Q24 18 36 18 H60 L74 32 V78 Q70 86 64 79 Q58 87 52 79 Q46 87 40 79 Q34 87 28 79 Q24 84 24 76 Z" fill={color} {...ink} />
      <path d="M60 18 V28 Q60 32 64 32 H74" fill="#e9cf5e" {...ink} strokeWidth={2.6} />
      <path d="M30 34 V60" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".55" />
    </g>
  );
}

const ART: Record<StickerName | 'ghost-coffee' | 'ghost-wave' | 'ghost-sleep' | 'sparkle', ReactNode> = {
  ghost: (
    <g>
      <GhostBody />
      <Face x={49} y={48} />
    </g>
  ),
  'ghost-coffee': (
    <g>
      <GhostBody />
      <Face x={45} y={46} gap={14} />
      {/* a takeaway cup, held close */}
      <path d="M62 50 L84 50 L81 80 Q81 82 79 82 H67 Q65 82 65 80 Z" fill="#fffaf0" {...ink} />
      <rect x="60" y="44" width="26" height="7" rx="3" fill="#d6c6ad" {...ink} />
      <path d="M63.6 60 H82.6 L81.6 70 H64.6 Z" fill="#c99a6b" {...ink} strokeWidth={2.4} />
      <path d="M52 66 Q58 70 64 66" fill="none" {...ink} />
      <path d="M68 38 q-3 -4 0 -8 M76 38 q-3 -4 0 -8" fill="none" stroke="#9c8f80" strokeWidth="2.2" strokeLinecap="round" className="stk-steam" />
    </g>
  ),
  'ghost-wave': (
    <g>
      <g className="stk-wave">
        <path d="M24 48 Q12 44 13 32" fill="none" {...ink} strokeWidth={6} />
        <path d="M24 48 Q12 44 13 32" fill="none" stroke="#f7e27c" strokeWidth="2.4" strokeLinecap="round" />
      </g>
      <GhostBody />
      <Face x={49} y={48} />
    </g>
  ),
  'ghost-sleep': (
    <g>
      <GhostBody color="#efe3b8" />
      <Face x={49} y={50} sleepy />
      <text x="70" y="16" fontFamily="Caveat" fontWeight="700" fontSize="16" fill={INK} className="stk-z">z</text>
      <text x="80" y="8" fontFamily="Caveat" fontWeight="700" fontSize="12" fill={INK} className="stk-z z2">z</text>
    </g>
  ),
  water: (
    <g>
      <path d="M33 30 Q33 24 39 24 H61 Q67 24 67 30 V84 Q67 92 59 92 H41 Q33 92 33 84 Z" fill="#dcedf8" {...ink} />
      <path d="M35 52 Q50 47 65 52 V84 Q65 90 59 90 H41 Q35 90 35 84 Z" fill="#a9d1ee" />
      <path d="M33 30 Q33 24 39 24 H61 Q67 24 67 30 V84 Q67 92 59 92 H41 Q33 92 33 84 Z" fill="none" {...ink} />
      <rect x="37" y="10" width="26" height="15" rx="4" fill="#8e949b" {...ink} />
      <path d="M41 13 V22 M46 13 V22 M51 13 V22 M56 13 V22" stroke="#6b7076" strokeWidth="1.6" />
      <path d="M63 14 Q75 12 72 24" fill="none" {...ink} />
      <path d="M38 34 V46" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".8" />
      <Face x={50} y={66} gap={13} />
    </g>
  ),
  coffee: (
    <g>
      <path d="M44 22 q-4 -6 0 -12 M54 22 q-4 -6 0 -12" fill="none" stroke="#9c8f80" strokeWidth="2.6" strokeLinecap="round" className="stk-steam" />
      <path d="M28 36 L72 36 L66 90 Q66 92 64 92 H36 Q34 92 34 90 Z" fill="#fffaf0" {...ink} />
      <rect x="24" y="27" width="52" height="10" rx="4" fill="#d6c6ad" {...ink} />
      <path d="M30.6 54 H69.4 L67.6 72 H32.4 Z" fill="#c99a6b" {...ink} />
      <Face x={50} y={62} gap={13} blush={false} />
      <path d="M31 42 L34 50" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".9" />
    </g>
  ),
  books: (
    <g>
      <rect x="18" y="66" width="64" height="18" rx="3" fill="#7fb59c" {...ink} />
      <path d="M70 66 V84 M75 66 V84" stroke={INK} strokeWidth="2.4" />
      <rect x="24" y="48" width="58" height="18" rx="3" fill="#fffaf0" {...ink} />
      <rect x="24" y="48" width="12" height="18" rx="3" fill="#e3a64a" {...ink} />
      <path d="M40 54 H78 M40 59 H78" stroke="#cfc4b2" strokeWidth="1.6" />
      <rect x="22" y="30" width="56" height="18" rx="3" fill="#c8553d" {...ink} />
      <path d="M32 30 V48 M37 30 V48" stroke={INK} strokeWidth="2.4" />
      <path d="M60 30 L60 14 Q60 12 62 12 H74 Q76 12 76 14 V30" fill="#fffaf0" {...ink} />
      <path d="M68 30 V14" stroke={INK} strokeWidth="2" opacity=".5" />
    </g>
  ),
  plan: (
    <g>
      <path d="M18 34 L28 24 H84 V76 L74 86 H18 Z" fill="#e9cf5e" {...ink} />
      <path d="M20 80 H72 M20 76 H72" stroke="#c9a93c" strokeWidth="1.4" />
      <path d="M18 34 H74 V86" fill="none" {...ink} />
      <path d="M18 24 H74 V70 Q60 66 50 76 Q40 84 18 82 Z" fill="#f7e27c" {...ink} />
      <path d="M28 38 l4 4 l8 -8 M28 52 l4 4 l8 -8" fill="none" {...ink} strokeWidth={2.6} />
      <path d="M46 38 H64 M46 52 H62 M28 64 H44" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
      <path d="M30 66 l2 2" fill="none" stroke="none" />
    </g>
  ),
  focus: (
    <g>
      <rect x="12" y="34" width="76" height="34" rx="17" fill="#f2b48f" {...ink} />
      <circle cx="71" cy="51" r="13" fill="#fffaf0" {...ink} />
      <Face x={34} y={48} gap={12} />
      <text x="50" y="92" textAnchor="middle" fontFamily="Caveat" fontWeight="700" fontSize="17" fill={INK}>focus on</text>
    </g>
  ),
  candle: (
    <g>
      <g className="stk-flame">
        <path d="M50 8 Q60 22 54 30 Q50 34 46 30 Q40 22 50 8 Z" fill="#f6a531" {...ink} strokeWidth={2.4} />
        <path d="M50 18 Q54 24 51 28 Q50 29 49 28 Q46 24 50 18 Z" fill="#ffe08a" />
      </g>
      <path d="M50 30 V38" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
      <path d="M24 42 Q24 36 30 36 H70 Q76 36 76 42 V84 Q76 92 68 92 H32 Q24 92 24 84 Z" fill="#f8ecd3" {...ink} />
      <ellipse cx="50" cy="42" rx="22" ry="4" fill="#efdcb6" {...ink} strokeWidth={2.2} />
      <rect x="24" y="56" width="52" height="20" fill="#fffaf0" {...ink} strokeWidth={2.4} />
      <path d="M50 71 C42 65 44 59 48 60 Q50 61 50 63 Q50 61 52 60 C56 59 58 65 50 71 Z" fill="#f2a48b" />
      <path d="M29 46 V80" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".7" />
    </g>
  ),
  wish: (
    <g>
      <text x="50" y="66" textAnchor="middle" fontFamily="Caveat" fontWeight="700" fontSize="44" fill={INK} letterSpacing="-1">11:11</text>
      <path d="M84 20 l2.4 6 6 2.4 -6 2.4 -2.4 6 -2.4 -6 -6 -2.4 6 -2.4z" fill="#f7d36a" {...ink} strokeWidth={2} className="stk-twinkle" />
      <text x="50" y="86" textAnchor="middle" fontFamily="Caveat" fontWeight="700" fontSize="14" fill="#7a6e62">make a wish</text>
    </g>
  ),
  sparkle: (
    <path d="M50 14 l8 26 26 10 -26 10 -8 26 -8 -26 -26 -10 26 -10z" fill="#f7d36a" {...ink} />
  ),
};

export type StickerArt = keyof typeof ART;

export function Sticker({ name, size = 64, rotate = 0, className = '', style, title }: { name: StickerArt; size?: number; rotate?: number; className?: string; style?: CSSProperties; title?: string }) {
  const art = ART[name];
  return (
    <svg className={`stk ${className}`} viewBox="-6 -6 112 112" width={size} height={size} style={{ rotate: `${rotate}deg`, ...style }} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      <g className="stk-die">{art}</g>
      <g className="stk-art">{art}</g>
    </svg>
  );
}

/** The mascot for the moment: coffee in the morning, a wave in the day, asleep after work. */
export function mascotFor(now: Date, workEndMin: number): StickerArt {
  const m = now.getHours() * 60 + now.getMinutes();
  if (m >= workEndMin || now.getHours() < 6) return 'ghost-sleep';
  if (now.getHours() < 11) return 'ghost-coffee';
  return 'ghost-wave';
}
