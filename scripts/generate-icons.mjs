// Generates every icon Stickies ships, from drawings in this file:
//
//   build/icon.icns            macOS app icon: the mascot sticker on a wall tile, in Apple's
//                              824/1024 tile with its shadow; hand-simplified art at 16 and 32 px
//   build/icon.ico             Windows app icon: the mascot sticker alone (Windows icons are
//                              freeform), 16-256 px, simpler art at 16-32 px
//   build/icon.png             1024 master (electron-builder, Linux)
//   electron/assets/app-icon*.png        window / dock icon at runtime
//   electron/assets/tray/*.png           menu bar (macOS template images, 16 + 32 px) and
//                                        Windows tray frames (16, 20, 24, 32 px), one per state
//
// The mascot is the same drawing as the in-app logo (renderer/components/Stickers.tsx: GhostBody + Face).
// Run: npm run icons:generate
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';
import png2icons from 'png2icons';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = (...p) => path.join(root, ...p);
fs.mkdirSync(out('build'), { recursive: true });
fs.mkdirSync(out('electron/assets/tray'), { recursive: true });

const INK = '#2b2620';
const BUTTER = '#f7e27c';
const svg = (w, h, body, vb = `0 0 ${w} ${h}`) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${vb}">${body}</svg>`;
const png = (s, size) => sharp(Buffer.from(s), { density: 72 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();

/* ------------------------------------------------------------------ */
/* the mascot, in the sticker's own 100-unit space                    */
/* ------------------------------------------------------------------ */

const BODY = 'M24 30 Q24 18 36 18 H60 L74 32 V78 Q70 86 64 79 Q58 87 52 79 Q46 87 40 79 Q34 87 28 79 Q24 84 24 76 Z';
const FOLD = 'M60 18 V28 Q60 32 64 32 H74';

/** Full detail, for 64 px and up: die-cut white edge, soft body light, folded corner, face with glints and blush. */
function mascot({ dieCut = true } = {}) {
  const ink = (w = 3) => `stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
  return `
    <defs>
      <linearGradient id="mb" x1="0.2" y1="0" x2="0.75" y2="1">
        <stop offset="0" stop-color="#fcec97"/><stop offset=".55" stop-color="${BUTTER}"/><stop offset="1" stop-color="#efd462"/>
      </linearGradient>
      <linearGradient id="mf" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#f1d86c"/><stop offset="1" stop-color="#ddbf4b"/>
      </linearGradient>
    </defs>
    ${dieCut ? `<path d="${BODY}" fill="#fffdf9" stroke="#fffdf9" stroke-width="13" stroke-linejoin="round"/>` : ''}
    <path d="${BODY}" fill="url(#mb)" ${ink()}/>
    <path d="M60 18 L74 32 H64 Q60 32 60 28 Z" fill="url(#mf)"/>
    <path d="${FOLD}" fill="none" ${ink(2.6)}/>
    <path d="M30 34 V60" stroke="#fff" stroke-width="3.2" stroke-linecap="round" opacity=".6"/>
    <ellipse cx="41" cy="48" rx="3.1" ry="4.4" fill="${INK}"/>
    <ellipse cx="57" cy="48" rx="3.1" ry="4.4" fill="${INK}"/>
    <circle cx="42" cy="46.4" r="1.05" fill="#fff"/>
    <circle cx="58" cy="46.4" r="1.05" fill="#fff"/>
    <ellipse cx="36" cy="55" rx="4" ry="2.3" fill="#f2a1a1" opacity=".78"/>
    <ellipse cx="62" cy="55" rx="4" ry="2.3" fill="#f2a1a1" opacity=".78"/>
    <path d="M46 54 q3 3 6 0" fill="none" ${ink(2.2)}/>`;
}

/** Simplified for 16-32 px: heavier ink, bigger eyes, no glints, blush or smile (they turn to mud that small). */
function mascotSmall() {
  return `
    <path d="${BODY}" fill="${BUTTER}" stroke="${INK}" stroke-width="5.5" stroke-linejoin="round"/>
    <path d="M60 18 L74 32 H62 Q60 32 60 30 Z" fill="#e2c552"/>
    <path d="M60 19 V30 H73" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>
    <ellipse cx="40.5" cy="49" rx="4.4" ry="6" fill="${INK}"/>
    <ellipse cx="57.5" cy="49" rx="4.4" ry="6" fill="${INK}"/>`;
}

/* ------------------------------------------------------------------ */
/* macOS app icon: Apple's tile (824 in 1024) with its drop shadow    */
/* ------------------------------------------------------------------ */

/** Apple's tile is a continuous-curvature rounded square; a superellipse (n = 5) is a close match. */
function squircle(x, y, size, n = 5, steps = 360) {
  const r = size / 2;
  const cx = x + r;
  const cy = y + r;
  const pts = [];
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    pts.push(`${(cx + r * Math.sign(c) * Math.abs(c) ** (2 / n)).toFixed(2)} ${(cy + r * Math.sign(s) * Math.abs(s) ** (2 / n)).toFixed(2)}`);
  }
  return `M${pts.join(' L')} Z`;
}

function tile(inner, { small = false } = {}) {
  const T = squircle(100, 100, 824);
  const dots = small
    ? ''
    : `<pattern id="dots" width="52" height="52" patternUnits="userSpaceOnUse" x="10" y="10"><circle cx="26" cy="26" r="4.2" fill="#78644a" opacity=".11"/></pattern>
       <rect x="100" y="100" width="824" height="824" fill="url(#dots)" clip-path="url(#tc)"/>`;
  return svg(1024, 1024, `
    <defs>
      <clipPath id="tc"><path d="${T}"/></clipPath>
      <linearGradient id="tg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#fbf7f0"/><stop offset="1" stop-color="#ede4d4"/>
      </linearGradient>
      <linearGradient id="te" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset=".25" stop-color="#fff" stop-opacity="0"/>
        <stop offset=".8" stop-color="#7a6447" stop-opacity="0"/><stop offset="1" stop-color="#7a6447" stop-opacity=".22"/>
      </linearGradient>
      <filter id="ts" x="-10%" y="-10%" width="120%" height="125%">
        <feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity=".3"/>
      </filter>
      <filter id="ss" x="-25%" y="-25%" width="150%" height="150%">
        <feDropShadow dx="0" dy="${small ? 10 : 18}" stdDeviation="${small ? 10 : 22}" flood-color="#3c280a" flood-opacity="${small ? 0.22 : 0.32}"/>
        <feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#3c280a" flood-opacity=".18"/>
      </filter>
    </defs>
    <path d="${T}" fill="url(#tg)" filter="url(#ts)"/>
    ${dots}
    <path d="${T}" fill="none" stroke="url(#te)" stroke-width="5" clip-path="url(#tc)"/>
    <g filter="url(#ss)">${inner}</g>`);
}

// the sticker sits a touch above centre with a slight tilt, the way you'd stick one on
const appMac = tile(`<g transform="translate(512 528) rotate(-6) scale(7.2) translate(-49 -52)">${mascot()}</g>`);
const appMacSmall = tile(`<g transform="translate(512 520) scale(8.6) translate(-49 -52)">${mascotSmall()}</g>`, { small: true });

/* ------------------------------------------------------------------ */
/* Windows app icon: freeform sticker, no tile                        */
/* ------------------------------------------------------------------ */

const appWin = svg(256, 256, `
  <defs><filter id="ws" x="-25%" y="-25%" width="150%" height="150%">
    <feDropShadow dx="0" dy="5" stdDeviation="6" flood-color="#3c280a" flood-opacity=".28"/>
  </filter></defs>
  <g filter="url(#ws)"><g transform="translate(128 132) rotate(-6) scale(2.72) translate(-49 -52)">${mascot()}</g></g>`);
const appWinSmall = svg(256, 256, `<g transform="translate(128 130) scale(3.3) translate(-49 -52)">${mascotSmall()}</g>`);

/* ------------------------------------------------------------------ */
/* tray / menu bar glyph, drawn on a 32-unit grid                     */
/* Lines and holes sit on whole pixels at 16 px (1 unit = 0.5 px).    */
/* ------------------------------------------------------------------ */

const GLYPH = 'M5 10.5 C5 6.4 8.4 3 12.5 3 H21 L27 9 V27 Q23.33 31 19.67 27 Q16 31 12.33 27 Q8.67 31 5 27 Z';

/**
 * @param {{eyes?: 'open'|'closed'|'wink'|'up', badge?: boolean, dy?: number, sy?: number, mode: 'template'|'color', sleepy?: boolean}} o
 */
function glyph({ eyes = 'open', badge = false, dy = 0, sy = 1, mode }) {
  const t = `translate(0 ${dy}) translate(16 29) scale(1 ${sy}) translate(-16 -29)`;
  const ey = eyes === 'up' ? 15 : 16;
  // eyes 8 units apart, centred on the body
  const openEye = (cx) => `<ellipse cx="${cx}" cy="${ey}" rx="1.9" ry="2.7"/>`;
  const shutEye = (cx) => `<path d="M${cx - 2} ${ey + 0.2} Q${cx} ${ey + 2.6} ${cx + 2} ${ey + 0.2}" fill="none" stroke-width="1.9" stroke-linecap="round"/>`;
  const left = eyes === 'closed' ? shutEye(12) : openEye(12);
  const right = eyes === 'closed' || eyes === 'wink' ? shutEye(20) : openEye(20);

  if (mode === 'template') {
    // black + alpha only; macOS tints it for light and dark menu bars
    return svg(32, 32, `
      <defs><mask id="m" maskUnits="userSpaceOnUse" x="-4" y="-4" width="40" height="40">
        <rect x="-4" y="-4" width="40" height="40" fill="#fff"/>
        <path d="M21 2 V9 H28" fill="none" stroke="#000" stroke-width="2"/>
        <g fill="#000" stroke="#000">${left}${right}</g>
        ${badge ? '<circle cx="27" cy="5" r="5.4" fill="#000"/>' : ''}
      </mask></defs>
      <g transform="${t}"><path d="${GLYPH}" fill="#000" mask="url(#m)"/></g>
      ${badge ? '<circle cx="27" cy="5" r="3.6" fill="#000"/>' : ''}`);
  }
  // Windows / Linux: the mascot's colours; reads on light and dark taskbars alike
  const sleepy = eyes === 'closed';
  return svg(32, 32, `
    <g transform="${t}">
      <path d="${GLYPH}" fill="${sleepy ? '#ece0b4' : BUTTER}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M21 3.6 V9.4 H26.4 Z" fill="${sleepy ? '#d9c98f' : '#ddbf4b'}"/>
      <path d="M21 3 V9.6 H27" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
      <g fill="${INK}" stroke="${INK}">${left}${right}</g>
    </g>
    ${badge ? `<circle cx="27" cy="5" r="4.4" fill="#ff5a36" stroke="#fff" stroke-width="1.6"/>` : ''}`);
}

/** Every face the tray can make. Hop frames play when a note lands; the last state is held after. */
const FRAMES = {
  idle: {},
  sleep: { eyes: 'closed' },
  due: { badge: true },
  'sleep-due': { eyes: 'closed', badge: true },
  wink: { eyes: 'wink' },
  blink: { eyes: 'closed' },
  hop1: { sy: 0.88 },
  hop2: { dy: -3, sy: 1.04, eyes: 'up' },
  hop3: { dy: -5, eyes: 'up' },
  hop4: { dy: -4, eyes: 'up' },
  hop5: { dy: -1 },
  hop6: { sy: 0.92 },
};

/* ------------------------------------------------------------------ */
/* write everything                                                   */
/* ------------------------------------------------------------------ */

const master = await png(appMac, 1024);
fs.writeFileSync(out('build/icon.png'), master);
fs.writeFileSync(out('electron/assets/app-icon.png'), await png(appMac, 512));
fs.writeFileSync(out('electron/assets/app-icon-win.png'), await png(appWin, 256));

// macOS .icns: per-size art where it matters
const icnsSizes = [
  ['icon_16x16.png', 16, appMacSmall],
  ['icon_16x16@2x.png', 32, appMacSmall],
  ['icon_32x32.png', 32, appMacSmall],
  ['icon_32x32@2x.png', 64, appMac],
  ['icon_128x128.png', 128, appMac],
  ['icon_128x128@2x.png', 256, appMac],
  ['icon_256x256.png', 256, appMac],
  ['icon_256x256@2x.png', 512, appMac],
  ['icon_512x512.png', 512, appMac],
  ['icon_512x512@2x.png', 1024, appMac],
];
if (process.platform === 'darwin') {
  const set = fs.mkdtempSync(path.join(os.tmpdir(), 'stickies-icon-')) + '/icon.iconset';
  fs.mkdirSync(set);
  for (const [name, size, art] of icnsSizes) fs.writeFileSync(path.join(set, name), await png(art, size));
  execFileSync('iconutil', ['-c', 'icns', set, '-o', out('build/icon.icns')]);
} else {
  fs.writeFileSync(out('build/icon.icns'), png2icons.createICNS(master, png2icons.BICUBIC, 0));
}

// Windows .ico: every size the shell asks for, simpler art at the small end
const ico = [];
for (const size of [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]) ico.push(await png(size <= 32 ? appWinSmall : appWin, size));
fs.writeFileSync(out('build/icon.ico'), await pngToIco(ico));

// tray frames
for (const [name, o] of Object.entries(FRAMES)) {
  const tmpl = glyph({ ...o, mode: 'template' });
  fs.writeFileSync(out(`electron/assets/tray/${name}Template.png`), await png(tmpl, 16));
  fs.writeFileSync(out(`electron/assets/tray/${name}Template@2x.png`), await png(tmpl, 32));
  const col = glyph({ ...o, mode: 'color' });
  for (const size of [16, 20, 24, 32]) fs.writeFileSync(out(`electron/assets/tray/${name}-${size}.png`), await png(col, size));
}

// sheets for checking the art (not shipped)
if (process.env.ICON_PREVIEW) {
  const dir = process.env.ICON_PREVIEW;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'mac-1024.png'), master);
  fs.writeFileSync(path.join(dir, 'mac-small-512.png'), await png(appMacSmall, 512));
  fs.writeFileSync(path.join(dir, 'win-256.png'), await png(appWin, 256));
  fs.writeFileSync(path.join(dir, 'win-small-256.png'), await png(appWinSmall, 256));
  for (const [name, o] of Object.entries(FRAMES)) {
    fs.writeFileSync(path.join(dir, `tray-${name}-template-256.png`), await png(glyph({ ...o, mode: 'template' }), 256));
    fs.writeFileSync(path.join(dir, `tray-${name}-color-256.png`), await png(glyph({ ...o, mode: 'color' }), 256));
  }
}
console.log('icons generated');
