'use client';

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Blind-pressed doodles. Like a letterpress pressed without ink: no colour of their own,
 * only a faint shadow line with a light edge under it, so they sit *in* the wall
 * instead of on it. They only go where the wall is empty: we measure what's on screen
 * and look for real gaps, so they never touch a note, a word or a button.
 */

const S = 120;

const DOODLES: Record<string, ReactNode> = {
  cloud: (
    <g>
      <path d="M30 78 Q14 78 16 64 Q18 52 32 54 Q34 36 52 36 Q66 36 70 48 Q78 40 88 46 Q98 52 94 64 Q106 66 104 76 Q102 84 92 82 Z" />
      <path d="M48 62 q3 3 6 0 M66 62 q3 3 6 0" />
      <path d="M56 70 q4 4 8 0" />
    </g>
  ),
  plane: (
    <g>
      <path d="M70 30 L104 22 L82 58 L74 46 Z" />
      <path d="M74 46 L104 22 M74 46 L72 60 L80 54" />
      <path d="M66 44 Q40 52 46 70 Q52 84 34 88 Q20 92 14 82" strokeDasharray="1 7" />
    </g>
  ),
  mug: (
    <g>
      <path d="M30 50 H80 V84 Q80 96 68 96 H42 Q30 96 30 84 Z" />
      <path d="M80 58 Q96 58 94 70 Q92 80 80 78" />
      <path d="M46 40 q-5 -7 0 -14 q5 -7 0 -14 M62 40 q-5 -7 0 -14 q5 -7 0 -14" />
      <path d="M55 80 C47 74 49 66 53 67 Q55 68 55 70 Q55 68 57 67 C61 66 63 74 55 80 Z" />
    </g>
  ),
  sparkles: (
    <g>
      <path d="M44 22 Q47 40 62 44 Q47 48 44 66 Q41 48 26 44 Q41 40 44 22 Z" />
      <path d="M84 58 Q86 70 96 72 Q86 74 84 86 Q82 74 72 72 Q82 70 84 58 Z" />
      <path d="M36 84 Q37 90 42 91 Q37 92 36 98 Q35 92 30 91 Q35 90 36 84 Z" />
    </g>
  ),
  steady: (
    <g>
      <text x="60" y="58" textAnchor="middle" fontSize="27" transform="rotate(-6 60 58)">slow &amp; steady</text>
      <path d="M22 74 Q60 64 100 70" />
    </g>
  ),
  lowkey: (
    <g>
      <text x="60" y="50" textAnchor="middle" fontSize="25" transform="rotate(-5 60 50)">low-key</text>
      <text x="62" y="78" textAnchor="middle" fontSize="25" transform="rotate(-5 60 78)">productive</text>
      <path d="M96 30 l3 -8 M102 36 l8 -3 M100 44 l7 3" />
    </g>
  ),
  ghost: (
    <g>
      <path d="M34 92 V48 Q34 26 58 26 H76 L88 38 V92 Q84 100 78 92 Q72 100 66 92 Q60 100 54 92 Q48 100 42 92 Q38 98 34 92 Z" />
      <path d="M76 26 V34 Q76 38 80 38 H88" />
      <path d="M52 56 v4 M70 56 v4 M57 68 q4 4 8 0" />
    </g>
  ),
  daisy: (
    <g>
      <circle cx="60" cy="50" r="11" />
      <path d="M60 39 Q52 20 60 14 Q68 20 60 39 M71 50 Q90 42 96 50 Q90 58 71 50 M60 61 Q68 80 60 86 Q52 80 60 61 M49 50 Q30 58 24 50 Q30 42 49 50 M68 42 Q80 26 88 28 Q86 38 68 42 M52 58 Q40 74 32 72 Q34 62 52 58 M68 58 Q86 62 88 72 Q78 74 68 58 M52 42 Q34 38 32 28 Q42 26 52 42" />
      <path d="M56 48 v1 M64 48 v1 M56 54 q4 3 8 0" />
      <path d="M60 86 Q58 100 62 110 M60 98 Q70 92 76 96" />
    </g>
  ),
  headphones: (
    <g>
      <path d="M28 72 V58 Q28 28 60 28 Q92 28 92 58 V72" />
      <rect x="22" y="62" width="16" height="28" rx="7" />
      <rect x="82" y="62" width="16" height="28" rx="7" />
      <path d="M52 86 V66 L70 62 V82" />
      <circle cx="48" cy="86" r="4" />
      <circle cx="66" cy="82" r="4" />
    </g>
  ),
  brb: (
    <g>
      <text x="58" y="56" textAnchor="middle" fontSize="27" transform="rotate(4 58 56)">brb,</text>
      <text x="60" y="82" textAnchor="middle" fontSize="27" transform="rotate(4 60 82)">focusing</text>
      <path d="M90 36 q6 -8 12 0" />
    </g>
  ),
};

const NAMES = Object.keys(DOODLES);

function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

type Spot = { x: number; y: number; name: string; rot: number };
type Box = { l: number; t: number; r: number; b: number };

/** Everything the eye reads as "something": notes, words, icons, buttons. */
function solidBoxes(root: HTMLElement, layer: HTMLElement, ox: number, oy: number): Box[] {
  const out: Box[] = [];
  for (const el of root.querySelectorAll<HTMLElement | SVGElement>('*')) {
    if (layer.contains(el)) continue;
    const isSvg = el instanceof SVGElement;
    if (isSvg && el.tagName.toLowerCase() !== 'svg') continue;
    const wrap = el.closest('.paper-wrap');
    if (wrap && wrap !== el) continue;
    let solid = isSvg || el.classList.contains('paper-wrap') || el.tagName === 'BUTTON' || el.tagName === 'IMG';
    if (!solid) {
      let kids = 0;
      for (const n of el.childNodes) {
        if (n.nodeType === 3 && n.textContent?.trim()) solid = true;
        if (n.nodeType === 1) kids++;
      }
      if (!kids) solid = solid || getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)';
    }
    if (!solid) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    out.push({ l: r.left - ox, t: r.top - oy, r: r.right - ox, b: r.bottom - oy });
  }
  return out;
}

export function GapDoodles({ seed, max = 4 }: { seed: string; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [spots, setSpots] = useState<Spot[]>([]);
  const [height, setHeight] = useState(0);

  useLayoutEffect(() => {
    const layer = ref.current;
    const main = layer?.parentElement;
    if (!layer || !main) return;
    let timer = 0;
    let last = '';

    const measure = () => {
      const mr = main.getBoundingClientRect();
      const ox = mr.left - main.scrollLeft;
      const oy = mr.top - main.scrollTop;
      const W = main.clientWidth;
      const H = Math.max(main.scrollHeight, main.clientHeight);
      const pad = 26; // breathing room around everything
      const boxes = solidBoxes(main, layer, ox, oy).map((b) => ({ l: b.l - pad, t: b.t - pad, r: b.r + pad, b: b.b + pad }));
      const free = (x: number, y: number) => boxes.every((b) => x + S < b.l || x > b.r || y + S < b.t || y > b.b);

      const rand = seeded(hash(seed));
      const order = [...NAMES].sort(() => rand() - 0.5);
      const cands: { x: number; y: number; k: number }[] = [];
      const top = 150; // below the greeting
      for (let y = top; y <= H - S - 20; y += 22) {
        for (let x = 30; x <= W - S - 30; x += 22) {
          if (!free(x, y)) continue;
          // stay off the floating new-note button in the corner of the window
          if (x > W - 190 && y - main.scrollTop > main.clientHeight - 190) continue;
          cands.push({ x, y, k: rand() });
        }
      }
      cands.sort((a, b) => a.k - b.k);
      const picked: Spot[] = [];
      for (const c of cands) {
        if (picked.length >= max) break;
        if (picked.some((p) => Math.hypot(p.x - c.x, p.y - c.y) < 300)) continue;
        picked.push({ x: c.x, y: c.y, name: order[picked.length % order.length], rot: Math.round((rand() - 0.5) * 16) });
      }
      const key = JSON.stringify(picked.map((p) => [Math.round(p.x / 44), Math.round(p.y / 44), p.name]));
      if (key !== last) {
        last = key;
        setSpots(picked);
      }
      setHeight(H);
    };

    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(measure, 450);
    };
    later();
    const ro = new ResizeObserver(later);
    ro.observe(main);
    for (const c of main.children) if (c !== layer) ro.observe(c);
    const mo = new MutationObserver((list) => {
      if (list.every((m) => layer.contains(m.target))) return;
      later();
    });
    mo.observe(main, { childList: true, subtree: true, characterData: true });
    return () => {
      window.clearTimeout(timer);
      ro.disconnect();
      mo.disconnect();
    };
  }, [seed, max]);

  return (
    <div ref={ref} className="gap-doodles" style={{ height }} aria-hidden>
      {spots.map((s) => (
        <svg key={`${s.name}-${Math.round(s.x / 44)}-${Math.round(s.y / 44)}`} className="gd" viewBox="0 0 120 120" width={S} height={S} style={{ left: s.x, top: s.y, rotate: `${s.rot}deg` }}>
          <g className="gd-hi">{DOODLES[s.name]}</g>
          <g className="gd-lo">{DOODLES[s.name]}</g>
        </svg>
      ))}
    </div>
  );
}
