'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { DOODLE_ART } from './doodle-art';

/**
 * Pressed doodles. Like a blind letterpress (pressed, no ink): the wall itself is pushed in,
 * so all you see is a shadowed upper edge, a lit lower edge and a hint of a hollow, with
 * the wall's own texture still showing through.
 *
 * - They only go where the wall is empty: we measure every note, word and button first.
 * - A fresh, random set the first time you open Stickies each day; it stays put all day.
 * - Mixed sizes, and each one presses in as it scrolls into view.
 */

const NAMES = Object.keys(DOODLE_ART);
const SIZES = [148, 120, 96, 76, 62, 50];
const STORE = 'stickies.doodles.v2';

function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type Day = { day: string; seed: number; pages: Record<string, Spot[]> };

/** Today's doodles: a new random seed on the first open of the day; each page's layout is saved once it's made. */
function readDay(): Day {
  const day = new Date().toDateString();
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null') as Day | null;
    if (saved && saved.day === day && saved.pages) return saved;
  } catch {
    /* fall through to a fresh day */
  }
  const fresh: Day = { day, seed: Math.floor(Math.random() * 2 ** 31), pages: {} };
  try {
    localStorage.setItem(STORE, JSON.stringify(fresh));
  } catch {
    /* private mode: still works for this session */
  }
  return fresh;
}

function savePage(scope: string, spots: Spot[]) {
  const d = readDay();
  d.pages[scope] = spots;
  try {
    localStorage.setItem(STORE, JSON.stringify(d));
  } catch {
    /* ignore */
  }
}

type Spot = { x: number; y: number; size: number; name: string; rot: number };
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
    let solid = isSvg || el.classList.contains('paper-wrap') || el.tagName === 'BUTTON' || el.tagName === 'IMG' || el.tagName === 'A';
    if (!solid) {
      const cs = getComputedStyle(el);
      const painted = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || cs.borderTopWidth !== '0px' || cs.backgroundImage !== 'none';
      for (const n of el.childNodes) {
        // words: measure the text itself, not the box around it (a heading's box spans the whole row)
        if (n.nodeType === 3 && n.textContent?.trim() && !painted) {
          const range = document.createRange();
          range.selectNodeContents(n);
          for (const r of range.getClientRects()) if (r.width > 1) out.push({ l: r.left - ox, t: r.top - oy, r: r.right - ox, b: r.bottom - oy });
        }
      }
      solid = painted;
    }
    if (!solid) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    out.push({ l: r.left - ox, t: r.top - oy, r: r.right - ox, b: r.bottom - oy });
  }
  return out;
}

function Pressed({ spot, index, animate, hidden }: { spot: Spot; index: number; animate: boolean; hidden: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  const [seen, setSeen] = useState(!animate);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !animate) return;
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [animate]);

  // the press is ~1.1 screen px deep at any size
  const d = (1.1 * 256) / spot.size;
  const id = `press-${index}-${spot.name}`;
  return (
    <svg
      ref={ref}
      className={`gd ${seen ? 'in' : ''} ${animate ? 'anim' : ''} ${hidden ? 'hid' : ''}`}
      viewBox="0 0 256 256"
      width={spot.size}
      height={spot.size}
      style={{ left: spot.x, top: spot.y, rotate: `${spot.rot}deg`, animationDelay: `${(index % 4) * 140}ms` }}
    >
      <defs>
        <filter id={id} x="-5%" y="-5%" width="110%" height="110%" colorInterpolationFilters="sRGB">
          <feOffset in="SourceAlpha" dx={d} dy={d} result="down" />
          <feComposite in="SourceAlpha" in2="down" operator="out" result="upperRim" />
          <feGaussianBlur in="upperRim" stdDeviation={d * 0.7} result="upperSoft" />
          <feFlood floodColor="#5c4429" floodOpacity="0.2" />
          <feComposite in2="upperSoft" operator="in" result="shade" />
          <feOffset in="SourceAlpha" dx={-d} dy={-d} result="up" />
          <feComposite in="SourceAlpha" in2="up" operator="out" result="lowerRim" />
          <feGaussianBlur in="lowerRim" stdDeviation={d * 0.6} result="lowerSoft" />
          <feFlood floodColor="#ffffff" floodOpacity="0.75" />
          <feComposite in2="lowerSoft" operator="in" result="light" />
          <feFlood floodColor="#7a5c38" floodOpacity="0.045" />
          <feComposite in2="SourceAlpha" operator="in" result="hollow" />
          <feMerge>
            <feMergeNode in="hollow" />
            <feMergeNode in="shade" />
            <feMergeNode in="light" />
          </feMerge>
        </filter>
      </defs>
      <g filter={`url(#${id})`}>
        {DOODLE_ART[spot.name].map((p, i) => (
          <path key={i} d={p} />
        ))}
      </g>
    </svg>
  );
}

/** Where today's doodles go on this page: only empty spots, mixed sizes, spread apart. */
function layout(main: HTMLElement, layer: HTMLElement, seed: number, max: number): Spot[] {
  const mr = main.getBoundingClientRect();
  const ox = mr.left - main.scrollLeft;
  const oy = mr.top - main.scrollTop;
  const W = main.clientWidth;
  const H = Math.max(main.scrollHeight, main.clientHeight);
  const boxes = solidBoxes(main, layer, ox, oy);
  const pad = 22; // breathing room around everything
  // an occupancy grid of 8px cells with a summed-area table: any square checks in O(1)
  const C = 8;
  const cols = Math.ceil(W / C) + 1;
  const rows = Math.ceil(H / C) + 1;
  const occ = new Uint8Array(cols * rows);
  const mark = (l: number, t: number, r: number, b: number) => {
    const c0 = Math.max(0, Math.floor(l / C)), c1 = Math.min(cols - 1, Math.floor(r / C));
    const r0 = Math.max(0, Math.floor(t / C)), r1 = Math.min(rows - 1, Math.floor(b / C));
    for (let y = r0; y <= r1; y++) occ.fill(1, y * cols + c0, y * cols + c1 + 1);
  };
  for (const b of boxes) mark(b.l - pad, b.t - pad, b.r + pad, b.b + pad);
  // the floating new-note button sits in the window's corner
  mark(W - 120, main.scrollTop + main.clientHeight - 120, W, main.scrollTop + main.clientHeight);
  const sat = new Uint32Array((cols + 1) * (rows + 1));
  for (let y = 0; y < rows; y++) {
    let run = 0;
    for (let x = 0; x < cols; x++) {
      run += occ[y * cols + x];
      sat[(y + 1) * (cols + 1) + x + 1] = sat[y * (cols + 1) + x + 1] + run;
    }
  }
  const free = (x: number, y: number, s: number) => {
    if (x < 12 || y < 18 || x + s > W - 12 || y + s > H - 8) return false;
    const c0 = Math.floor(x / C), r0 = Math.floor(y / C);
    const c1 = Math.min(cols, Math.ceil((x + s) / C)), r1 = Math.min(rows, Math.ceil((y + s) / C));
    const w = cols + 1;
    return sat[r1 * w + c1] - sat[r0 * w + c1] - sat[r1 * w + c0] + sat[r0 * w + c0] === 0;
  };

  const rand = seeded(seed);
  const names = [...NAMES].sort(() => rand() - 0.5);
  const prefs = Array.from({ length: max * 3 }, () => SIZES[Math.floor(rand() * SIZES.length)]);
  const jitter = Array.from({ length: max * 3 }, () => rand());
  const picked: Spot[] = [];
  for (let i = 0; i < prefs.length && picked.length < max; i++) {
    // try the size we wanted, then smaller ones, so small gaps (like the header) still get one
    for (const size of SIZES.filter((s) => s <= prefs[i])) {
      let best: { x: number; y: number; k: number } | null = null;
      for (let y = 18; y <= H - size; y += 18) {
        for (let x = 12; x <= W - size; x += 18) {
          if (!free(x, y, size)) continue;
          const cx = x + size / 2;
          const cy = y + size / 2;
          if (picked.some((p) => Math.hypot(p.x + p.size / 2 - cx, p.y + p.size / 2 - cy) < (p.size + size) / 2 + 150)) continue;
          const k = Math.abs(Math.sin(x * 12.9898 + y * 78.233 + seed + i * 3.7));
          if (!best || k < best.k) best = { x, y, k };
        }
      }
      if (!best) continue;
      picked.push({ x: best.x, y: best.y, size, name: names[picked.length % names.length], rot: Math.round((jitter[i] - 0.5) * 22) });
      break;
    }
  }
  return picked;
}

/**
 * The first time a page opens each day, we wait for it to settle, place its doodles and save them.
 * For the rest of the day they come back exactly there, at once, with no animation and no reshuffle.
 * If a note later lands on one, that doodle just fades out; it never moves.
 */
export function GapDoodles({ scope, max = 5 }: { scope: string; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [spots, setSpots] = useState<Spot[]>([]);
  const [fresh, setFresh] = useState(false);
  const [hidden, setHidden] = useState<boolean[]>([]);
  const [height, setHeight] = useState(0);

  useLayoutEffect(() => {
    const layer = ref.current;
    const main = layer?.parentElement;
    if (!layer || !main) return;
    const today = readDay();
    let placed: Spot[] | null = today.pages[scope] ?? null;
    if (placed) {
      setSpots(placed);
      setFresh(false);
      setHeight(Math.max(main.scrollHeight, main.clientHeight));
    }

    // hide (never move) any doodle that something now sits on
    const check = () => {
      if (!placed) return;
      const mr = main.getBoundingClientRect();
      const boxes = solidBoxes(main, layer, mr.left - main.scrollLeft, mr.top - main.scrollTop);
      const W = main.clientWidth;
      const H = Math.max(main.scrollHeight, main.clientHeight);
      const pad = 8;
      setHidden(placed.map((p) => p.x + p.size > W || boxes.some((b) => p.x + p.size > b.l - pad && p.x < b.r + pad && p.y + p.size > b.t - pad && p.y < b.b + pad)));
      setHeight(H);
    };

    // first open today: wait until the page stops changing (notes load and fly in), then place once
    const started = performance.now();
    let quietTimer = 0;
    // notes fly in with transforms no observer reports: only place once nothing has moved for a moment
    const shape = () => [...main.querySelectorAll('.paper-wrap, .stk, h1, button')].map((e) => {
      const r = e.getBoundingClientRect();
      return `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)}`;
    }).join('|');
    let lastShape = '';
    const place = () => {
      if (placed) return;
      const now = shape();
      if (now !== lastShape && performance.now() - started < 6000) {
        lastShape = now;
        quietTimer = window.setTimeout(place, 300);
        return;
      }
      placed = layout(main, layer, today.seed + scope.length * 7919, max);
      savePage(scope, placed);
      setSpots(placed);
      setFresh(true);
      check();
    };
    const settle = () => {
      window.clearTimeout(quietTimer);
      const wait = Math.max(700, 1400 - (performance.now() - started));
      quietTimer = window.setTimeout(place, wait);
    };
    // a returning visit: check again once the notes have finished flying in
    const recheck = [1200, 2600].map((t) => window.setTimeout(() => check(), t));

    let checkTimer = 0;
    const changed = () => {
      if (!placed) return settle();
      window.clearTimeout(checkTimer);
      checkTimer = window.setTimeout(check, 250);
    };
    changed();
    const ro = new ResizeObserver(changed);
    ro.observe(main);
    for (const c of main.children) if (c !== layer) ro.observe(c);
    const mo = new MutationObserver((list) => {
      if (list.every((m) => layer.contains(m.target))) return;
      changed();
    });
    mo.observe(main, { childList: true, subtree: true, characterData: true });
    return () => {
      window.clearTimeout(quietTimer);
      recheck.forEach((t) => window.clearTimeout(t));
      window.clearTimeout(checkTimer);
      ro.disconnect();
      mo.disconnect();
    };
  }, [scope, max]);

  return (
    <div ref={ref} className="gap-doodles" style={{ height }} aria-hidden>
      {spots.map((s, i) => (
        <Pressed key={`${scope}-${i}`} spot={s} index={i} animate={fresh} hidden={!!hidden[i]} />
      ))}
    </div>
  );
}
