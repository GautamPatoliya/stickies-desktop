// Generates app + tray icons from SVG: build/icon.{png,ico,icns}, electron/assets/*.png
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';
import png2icons from 'png2icons';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = (...p) => path.join(root, ...p);
fs.mkdirSync(out('build'), { recursive: true });
fs.mkdirSync(out('electron/assets'), { recursive: true });

// App icon: a butter sticky note, slightly tilted, with a strip of tape and two pen lines.
const appSvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <filter id="s" x="-20%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="28" stdDeviation="30" flood-color="#3c280a" flood-opacity=".28"/>
    </filter>
    <linearGradient id="p" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff2a8"/><stop offset="1" stop-color="#ffe27a"/>
    </linearGradient>
  </defs>
  <g transform="rotate(-6 512 512)" filter="url(#s)">
    <path d="M200 210 H824 V744 Q824 820 748 826 L200 826 Z" fill="url(#p)"/>
    <path d="M824 744 Q824 820 748 826 L760 760 Z" fill="#000" opacity=".07"/>
  </g>
  <g transform="rotate(-6 512 512)">
    <path d="M300 420 Q420 400 560 418 T740 410" stroke="#2b2620" stroke-width="34" fill="none" stroke-linecap="round"/>
    <path d="M300 540 Q400 524 520 538" stroke="#2b2620" stroke-width="34" fill="none" stroke-linecap="round" opacity=".85"/>
  </g>
  <rect x="402" y="160" width="230" height="84" rx="6" fill="#fff" opacity=".72" transform="rotate(-10 517 202)"/>
</svg>`;

// Tray: monochrome note with folded corner (template image on macOS).
const traySvg = (color) => `
<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <path d="M12 10 H52 V40 L40 54 H12 Z" fill="none" stroke="${color}" stroke-width="5" stroke-linejoin="round"/>
  <path d="M52 40 H40 V54" fill="none" stroke="${color}" stroke-width="5" stroke-linejoin="round"/>
  <path d="M20 24 H42 M20 33 H34" stroke="${color}" stroke-width="5" stroke-linecap="round"/>
</svg>`;

const png = (svg, size) => sharp(Buffer.from(svg)).resize(size, size).png().toBuffer();

const icon1024 = await png(appSvg, 1024);
fs.writeFileSync(out('build/icon.png'), icon1024);
fs.writeFileSync(out('electron/assets/app-icon.png'), await png(appSvg, 512));
fs.writeFileSync(out('build/icon.ico'), await pngToIco([await png(appSvg, 256)]));
fs.writeFileSync(out('build/icon.icns'), png2icons.createICNS(icon1024, png2icons.BICUBIC, 0));

fs.writeFileSync(out('electron/assets/trayTemplate.png'), await png(traySvg('#000'), 16));
fs.writeFileSync(out('electron/assets/trayTemplate@2x.png'), await png(traySvg('#000'), 32));
fs.writeFileSync(out('electron/assets/tray-32.png'), await png(traySvg('#2b2620'), 32));
console.log('icons generated');
