'use client';

/**
 * Builds a picture of a note from the note itself — not a screenshot.
 *
 * The note is laid out and drawn again on a canvas at 3x: the same paper (colour,
 * grain, lines, grid, kraft fibres, torn edge from its own seed), the same tape, pin
 * or clip, the handwriting in Caveat, its checklist and link, and its sticker. So the
 * picture is sharp at any size, doesn't depend on what's on screen, scrolled, hovered
 * or covered, and looks the same on every computer.
 */

import { handSize, type HandSize } from '@shared/lines';
import { renderToStaticMarkup } from 'react-dom/server';
import { describeRepeat } from '@shared/habits';
import { linkLabel } from '@shared/extras';
import { rng } from '@shared/look';
import { stickerOf } from '@shared/stickers';
import type { Note, NoteColor } from '@shared/types';
import { Clip, Pin } from '@/components/Pin';
import { Sticker } from '@/components/Stickers';
import { fmtTime } from '@/lib/api';

export type Backdrop = 'wall' | 'clear';

const INK = '#2b2620';
const MUTED = '#6f675b';
const WALL = '#faf7f1';
const COLOR: Record<NoteColor, string> = { butter: '#ffe98a', peach: '#ffc9a8', mint: '#bdf0cf', lilac: '#d9c8ff', sky: '#bfe3ff', pink: '#ffc2dc' };
const PAPER_BG = { notebook: '#fdfcf7', grid: '#fbfbf6', kraft: '#d9bf96', card: '#fffefb' } as const;

/** pixels per CSS pixel in the PNG */
const SCALE = 3;
/** the note's width, in the wall's own units, so it keeps the wall's proportions */
const NOTE_W = 300;
const MARGIN = 56;

type Ctx = CanvasRenderingContext2D;
type Line = { text: string; width: number };

async function fontsReady() {
  await Promise.all([
    document.fonts.load('700 30px Caveat'),
    document.fonts.load('500 13px "DM Sans"'),
    document.fonts.load('700 11px "DM Sans"'),
  ]);
  await document.fonts.ready;
}

/** Word wrap with measureText; a word too long for a line is broken by letters. */
function wrap(ctx: Ctx, text: string, max: number): Line[] {
  const out: Line[] = [];
  for (const para of text.split('\n')) {
    // an indent someone typed is kept, on the first row of that line
    let line = para.match(/^\s+(?=\S)/)?.[0].replace(/\t/g, '    ') ?? '';
    const push = () => {
      out.push({ text: line, width: ctx.measureText(line).width });
      line = '';
    };
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const tryLine = line.trim() ? `${line} ${word}` : line + word;
      if (ctx.measureText(tryLine).width <= max) {
        line = tryLine;
        continue;
      }
      if (line.trim()) push();
      if (ctx.measureText(word).width <= max) {
        line = word;
        continue;
      }
      for (const ch of word) {
        if (ctx.measureText(line + ch).width > max && line) push();
        line += ch;
      }
    }
    // an empty line stays an empty line
    if (line || !para.trim()) push();
  }
  return out;
}

/** Same steps as the wall's title sizes (.sz-xl … .sz-xs). */
const TITLE: Record<HandSize, { size: number; lh: number }> = {
  xl: { size: 32, lh: 1.02 },
  l: { size: 27, lh: 1.06 },
  m: { size: 23, lh: 1.1 },
  s: { size: 20, lh: 1.14 },
  xs: { size: 19, lh: 1.16 },
};

function svgImage(markup: string, css = ''): Promise<HTMLImageElement> {
  const withNs = markup.includes('xmlns=') ? markup : markup.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  const styled = css ? withNs.replace(/(<svg[^>]*>)/, `$1<style>${css}</style>`) : withNs;
  const img = new Image();
  img.decoding = 'sync';
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(styled)}`;
  return img.decode().then(() => img);
}

/**
 * An SVG drawn as an image can't see the page's web fonts, so a sticker with lettering
 * ("focus on", "11:11") gets Caveat embedded, read once from the app's own bundled font.
 */
let caveatCss: Promise<string> | null = null;
function embeddedCaveat(): Promise<string> {
  caveatCss ??= (async () => {
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of Array.from(rules)) {
        if (!(rule instanceof CSSFontFaceRule)) continue;
        const fam = rule.style.getPropertyValue('font-family').replace(/['"]/g, '').trim();
        const weight = rule.style.getPropertyValue('font-weight').trim();
        const range = rule.style.getPropertyValue('unicode-range');
        // the basic latin file: its range starts at U+0 (written "U+0-FF" or "U+0000-00FF")
        if (fam !== 'Caveat' || weight !== '700' || (range && !/^\s*U\+0+-0*FF\b/i.test(range))) continue;
        const m = /url\(["']?([^"')]+\.woff2)["']?\)/.exec(rule.style.getPropertyValue('src'));
        if (!m) continue;
        const url = new URL(m[1], sheet.href ?? location.href).href;
        const blob = await (await fetch(url)).blob();
        const data = await new Promise<string>((res) => {
          const fr = new FileReader();
          fr.onload = () => res(String(fr.result));
          fr.readAsDataURL(blob);
        });
        return `@font-face{font-family:Caveat;font-weight:700;src:url(${data}) format('woff2')}`;
      }
    }
    return '';
  })().catch(() => '');
  return caveatCss;
}

// the white die-cut edge lives in globals.css; a standalone SVG needs it inline
const STICKER_CSS =
  '.stk-die,.stk-die *{fill:#fffdf9!important;stroke:#fffdf9!important;stroke-width:13px!important;stroke-linejoin:round!important;stroke-linecap:round!important;opacity:1!important}';

/** Paper grain, the same feel as the wall's ::after noise. Seeded, so a note's grain never changes. */
function grain(seed: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 140 * SCALE;
  const g = c.getContext('2d')!;
  const img = g.createImageData(c.width, c.height);
  const r = rng(seed || 7);
  for (let i = 0; i < img.data.length; i += 4) {
    img.data[i] = 77;
    img.data[i + 1] = 61;
    img.data[i + 2] = 41;
    img.data[i + 3] = r() < 0.45 ? 6 + Math.floor(r() * 3) * 9 : 0;
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** The sheet's outline: a rounded sticky, or a torn notebook/grid/kraft edge from the note's own tear seed. */
function sheetPath(note: Note, w: number, h: number): Path2D {
  const p = new Path2D();
  const torn = note.paper === 'notebook' || note.paper === 'grid' ? { bottom: true } : note.paper === 'kraft' ? { bottom: true, right: true } : null;
  if (!torn) {
    const rr = note.paper === 'sticky' ? [4, 4, 16, 4] : note.paper === 'card' ? [1, 1, 1, 1] : [0, 0, 0, 0];
    p.roundRect(0, 0, w, h, rr);
    return p;
  }
  // same walk as tearPath() in shared/look.ts, so the picture tears where the wall does
  const r = rng(note.look.tearSeed);
  p.moveTo(0, 0);
  p.lineTo(w, 0);
  if (torn.right) for (let y = 0; y <= 100; y += 4) p.lineTo(w - r() * 5, (y / 100) * h);
  else p.lineTo(w, h - (torn.bottom ? 4 : 0));
  if (torn.bottom) for (let x = 100; x >= 0; x -= 3) p.lineTo((x / 100) * w, h - r() * 7);
  else p.lineTo(0, h);
  p.closePath();
  return p;
}

function fillPaper(ctx: Ctx, note: Note, w: number, h: number) {
  const kind = note.paper;
  ctx.fillStyle = kind === 'sticky' ? COLOR[note.color] : PAPER_BG[kind];
  ctx.fillRect(0, 0, w, h);
  if (kind === 'sticky') {
    // the soft sheen and grain of a real sticky
    const a = (160 * Math.PI) / 180;
    const len = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a));
    const cx = w / 2;
    const cy = h / 2;
    const dx = (Math.sin(a) * len) / 2;
    const dy = (-Math.cos(a) * len) / 2;
    const sheen = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
    sheen.addColorStop(0, 'rgba(255,255,255,0.28)');
    sheen.addColorStop(0.55, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.scale(1 / SCALE, 1 / SCALE);
    ctx.fillStyle = ctx.createPattern(grain(note.look.tearSeed), 'repeat')!;
    ctx.fillRect(0, 0, w * SCALE, h * SCALE);
    ctx.restore();
  }
  if (kind === 'notebook') {
    ctx.fillStyle = 'rgba(90,130,200,0.28)';
    for (let y = 12 + 21; y < h; y += 22) ctx.fillRect(0, y, w, 1);
    ctx.fillStyle = 'rgba(222,90,90,0.45)';
    ctx.fillRect(24, 0, 1.5, h);
  }
  if (kind === 'grid') {
    ctx.fillStyle = 'rgba(90,150,170,0.22)';
    for (let y = 0; y < h; y += 14) ctx.fillRect(0, y, w, 1);
    for (let x = 0; x < w; x += 14) ctx.fillRect(x, 0, 1, h);
  }
  if (kind === 'card') {
    ctx.fillStyle = 'rgba(90,130,200,0.25)';
    for (let y = 52 + 21; y < h; y += 22) ctx.fillRect(0, y, w, 1);
    ctx.fillStyle = 'rgba(222,90,90,0.5)';
    ctx.fillRect(0, 50, w, 1.5);
  }
  if (kind === 'kraft') {
    const r = rng(note.look.tearSeed + 11);
    for (let y = 0; y < h; y += 5) {
      for (let x = 0; x < w; x += 5) {
        ctx.fillStyle = `rgba(90,60,20,${0.05 + r() * 0.07})`;
        ctx.beginPath();
        ctx.arc(x + r() * 2, y + r() * 2, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    for (let y = 3; y < h; y += 7) for (let x = 2; x < w; x += 7) ctx.fillRect(x, y, 1.2, 1.2);
  }
}

function tape(ctx: Ctx, note: Note, w: number) {
  const cx = (note.look.tapeX / 100) * w;
  const tw = note.look.tapeW;
  ctx.save();
  ctx.translate(cx, -9 + 10);
  ctx.rotate((note.look.tapeAngle * Math.PI) / 180);
  const g = ctx.createLinearGradient(-tw / 2, 0, tw / 2, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.06, 'rgba(250,248,242,0.72)');
  g.addColorStop(0.94, 'rgba(250,248,242,0.72)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.shadowColor = 'rgba(60,40,10,0.12)';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 1;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(-tw / 2, -10, tw, 20, 2);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  // a faint frosted texture, so it reads as tape on any paper
  const r = rng(note.look.tearSeed + 3);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  for (let i = 0; i < 18; i++) ctx.fillRect(-tw / 2 + 4 + r() * (tw - 8), -9 + r() * 18, 1.2, 1.2);
  ctx.restore();
}

function checkbox(ctx: Ctx, x: number, y: number, done: boolean) {
  ctx.save();
  ctx.translate(x + 7.5, y + 7.5);
  ctx.rotate((-3 * Math.PI) / 180);
  ctx.strokeStyle = 'rgba(43,38,32,0.7)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(-7.5, -7.5, 15, 15, [4, 3, 5, 3]);
  ctx.stroke();
  if (done) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-5, 0.5);
    ctx.lineTo(-2, 3.5);
    ctx.lineTo(4.5, -4);
    ctx.stroke();
  }
  ctx.restore();
}

// the same two loops as the link chip's icon (made on use: Path2D only exists in the browser)
const LINK_ICON = ['M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2.1-2.1a2.6 2.6 0 0 0-3.7-3.7l-.9.9', 'M9.2 6.8a2.6 2.6 0 0 0-3.7 0L3.4 8.9a2.6 2.6 0 0 0 3.7 3.7l.9-.9'];

/** What the note says under its title: when, and whether it repeats. */
function metaLine(note: Note): { when: string; repeat: string | null } {
  const due = note.dueAt ? new Date(note.dueAt) : null;
  const when = due ? `${due.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).toLowerCase()} · ${fmtTime(due)}` : 'no time';
  return { when, repeat: note.repeat.kind !== 'none' ? describeRepeat(note.repeat, note.workOnly) : null };
}

export async function buildNoteImage(note: Note, backdrop: Backdrop = 'wall'): Promise<Blob> {
  await fontsReady();
  const measure = document.createElement('canvas').getContext('2d')!;

  // ---- lay out, in the wall's units ----
  // Everything is placed by its baseline. On lined paper (notebook, index card) each
  // baseline is snapped onto a ruled line, the way you'd actually write on it.
  const pad = note.paper === 'notebook' ? { l: 36, r: 18 } : { l: 18, r: 18 };
  const top = note.paper === 'card' ? 58 : 24;
  const inner = NOTE_W - pad.l - pad.r;
  const sticker = stickerOf(note);
  const firstRule = note.paper === 'notebook' ? 33 : note.paper === 'card' ? 73 : null;
  const RULE = 22;
  /** the first baseline at or below b: itself on plain paper, a ruled line on lined paper */
  const onLine = (b: number) => (firstRule === null ? b : firstRule + RULE * Math.max(0, Math.ceil((b + 3 - firstRule) / RULE)) - 3);
  const step = (natural: number) => (firstRule === null ? natural : RULE * Math.max(1, Math.ceil(natural / RULE - 0.25)));

  const { size, lh } = TITLE[handSize(note.text)];
  measure.font = `700 ${size}px Caveat`;
  const title = wrap(measure, note.text, inner);
  const titleBase: number[] = [];
  let b = onLine(top + size * 0.86);
  for (let i = 0; i < title.length; i++) {
    titleBase.push(b);
    b += step(size * lh);
  }
  let cur = titleBase[titleBase.length - 1] + size * 0.28;

  const link = note.link ? linkLabel(note.link, 30) : null;
  measure.font = '500 12px "DM Sans"';
  const linkW = link ? Math.min(inner, 7 + 13 + 6 + measure.measureText(link).width + 9) : 0;
  const chipH = firstRule === null ? 24 : 20;
  let linkTop = 0;
  if (link) {
    if (firstRule === null) linkTop = cur + 10;
    else linkTop = onLine(cur + 8 + chipH - 4) + 3 - chipH - 1;
    cur = linkTop + chipH;
  }

  const items = note.items ?? [];
  measure.font = '700 18px Caveat';
  const itemLines = items.map((it) => wrap(measure, it.text, inner - 23));
  const itemBase: number[][] = [];
  for (const lines of itemLines) {
    // on lined paper each step takes the very next line; on plain paper, a little air between them
    const first = firstRule !== null && itemBase.length ? itemBase[itemBase.length - 1].at(-1)! + RULE : onLine(cur + (itemBase.length ? 6 : link ? 8 : 4) + 14);
    const bases = lines.map((_, k) => first + k * step(20.7));
    itemBase.push(bases);
    cur = bases[bases.length - 1] + 4;
  }
  const lastItem = itemBase.length ? itemBase[itemBase.length - 1].at(-1)! : 0;
  const countBase = items.length > 1 ? (firstRule !== null ? lastItem + RULE : onLine(cur + 14)) : 0;
  if (countBase) cur = countBase + 3;

  const meta = metaLine(note);
  const metaBase = firstRule !== null && (countBase || lastItem) ? (countBase || lastItem) + RULE * (countBase ? 1 : 2) : onLine(cur + 10 + 12);
  cur = metaBase + 6;
  const noteH = Math.max(150, cur + 18);

  const tilt = Math.max(-2.5, Math.min(2.5, note.look.tilt));
  const margin = backdrop === 'wall' ? MARGIN : 36;
  const W = NOTE_W + margin * 2;
  const H = noteH + margin * 2 + (backdrop === 'wall' ? 26 : 0);

  // ---- draw ----
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(W * SCALE);
  canvas.height = Math.round(H * SCALE);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(SCALE, SCALE);
  ctx.imageSmoothingQuality = 'high';

  if (backdrop === 'wall') {
    ctx.fillStyle = WALL;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(120,100,70,0.09)';
    for (let dy = 0; dy < H; dy += 18) for (let dx = 0; dx < W; dx += 18) {
      ctx.beginPath();
      ctx.arc(dx, dy, 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.save();
  ctx.translate(margin + NOTE_W / 2, margin + noteH / 2);
  ctx.rotate((tilt * Math.PI) / 180);
  ctx.translate(-NOTE_W / 2, -noteH / 2);

  const sheet = sheetPath(note, NOTE_W, noteH);
  const base = note.paper === 'sticky' ? COLOR[note.color] : PAPER_BG[note.paper];
  // shadow: the wall's two soft layers, cast by a sheet of the paper's own colour (no dark seam at the edge)
  ctx.save();
  ctx.fillStyle = base;
  ctx.shadowColor = 'rgba(60,40,10,0.2)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 12;
  ctx.fill(sheet);
  ctx.shadowColor = 'rgba(60,40,10,0.1)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1.5;
  ctx.fill(sheet);
  ctx.restore();

  ctx.save();
  ctx.clip(sheet);
  fillPaper(ctx, note, NOTE_W, noteH);
  if (note.look.hold === 'clip') {
    // the clip's bite pulls the top edge in a little
    const g = ctx.createLinearGradient(0, 0, 0, 9);
    g.addColorStop(0, 'rgba(40,25,10,0.18)');
    g.addColorStop(1, 'rgba(40,25,10,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, NOTE_W, 9);
  }
  ctx.restore();

  // words
  ctx.fillStyle = INK;
  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 ${size}px Caveat`;
  title.forEach((l, i) => ctx.fillText(l.text, pad.l, titleBase[i]));

  if (link) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(pad.l, linkTop, linkW, chipH, chipH / 2);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(43,38,32,0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.translate(pad.l + 7, linkTop + (chipH - 13) / 2);
    ctx.scale(13 / 16, 13 / 16);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    for (const d of LINK_ICON) ctx.stroke(new Path2D(d));
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(pad.l, linkTop, linkW - 8, chipH);
    ctx.clip();
    ctx.fillStyle = INK;
    ctx.font = '500 12px "DM Sans"';
    ctx.fillText(link, pad.l + 7 + 13 + 6, linkTop + chipH / 2 + 4.2);
    ctx.restore();
  }

  items.forEach((it, i) => {
    checkbox(ctx, pad.l, itemBase[i][0] - 13, it.done);
    ctx.font = '700 18px Caveat';
    ctx.fillStyle = it.done ? 'rgba(43,38,32,0.5)' : INK;
    itemLines[i].forEach((l, k) => {
      const by = itemBase[i][k];
      ctx.fillText(l.text, pad.l + 23, by);
      if (it.done) {
        ctx.save();
        ctx.strokeStyle = 'rgba(43,38,32,0.6)';
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pad.l + 21, by - 5.5);
        ctx.lineTo(pad.l + 25 + l.width, by - 6.5);
        ctx.stroke();
        ctx.restore();
      }
    });
  });
  if (countBase) {
    const done = items.filter((i) => i.done).length;
    ctx.font = '500 11.5px "DM Sans"';
    ctx.fillStyle = MUTED;
    ctx.fillText(`${done}/${items.length}`, pad.l, countBase);
  }

  ctx.globalAlpha = 0.78;
  ctx.fillStyle = INK;
  ctx.font = '500 12.5px "DM Sans"';
  ctx.fillText(meta.when, pad.l, metaBase);
  if (meta.repeat) {
    const x = pad.l + ctx.measureText(meta.when).width + 6;
    ctx.font = '700 11px "DM Sans"';
    const label = `↻ ${meta.repeat}`;
    const w = ctx.measureText(label).width + 12;
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.beginPath();
    ctx.roundRect(x, metaBase - 12.5, w, 17, 6);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.fillText(label, x + 6, metaBase);
  }
  ctx.globalAlpha = 1;

  // what holds it up
  const hold = note.look.hold ?? 'tape';
  const hx = (note.look.tapeX / 100) * NOTE_W;
  if (hold === 'tape') tape(ctx, note, NOTE_W);
  else {
    const isPin = hold === 'pin';
    const img = await svgImage(renderToStaticMarkup(isPin ? <Pin color={note.look.pinColor} x={0} /> : <Clip x={0} />).replace(/ style="[^"]*"/, ''));
    ctx.save();
    ctx.filter = isPin ? 'drop-shadow(3px 4px 2px rgba(40,25,10,0.28))' : 'drop-shadow(2px 4px 2px rgba(40,25,10,0.3))';
    if (isPin) ctx.drawImage(img, hx - 13, -14, 26, 26);
    else ctx.drawImage(img, hx - 17, -16, 34, 36);
    ctx.restore();
  }

  // the sticker, over the bottom corner
  if (sticker) {
    const s = 68;
    const markup = renderToStaticMarkup(<Sticker name={sticker} size={s * SCALE} />).replace(/ style="[^"]*"/, '');
    const font = markup.includes('<text') ? await embeddedCaveat() : '';
    const img = await svgImage(markup, font + STICKER_CSS);
    ctx.save();
    ctx.translate(NOTE_W + 14 - s / 2, noteH + 16 - s / 2);
    ctx.rotate((((note.look.tearSeed % 30) - 15) * Math.PI) / 180);
    ctx.filter = 'drop-shadow(0 1.5px 1px rgba(40,25,10,0.22)) drop-shadow(0 6px 8px rgba(40,25,10,0.12))';
    ctx.drawImage(img, -s / 2, -s / 2, s, s);
    ctx.restore();
  }
  ctx.restore();

  // a quiet signature, only on the wall backdrop
  if (backdrop === 'wall') {
    ctx.font = '700 17px Caveat';
    ctx.fillStyle = 'rgba(111,103,91,0.75)';
    const sig = 'stickies';
    ctx.fillText(sig, W - margin / 2 - ctx.measureText(sig).width, H - 18);
  }

  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('could not build the picture'))), 'image/png'));
}

export function pictureName(note: Note): string {
  const base = note.text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'note';
  return `${base}.png`;
}
