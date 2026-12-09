// Release notes for the version in package.json, taken from CHANGELOG.md.
//
//   node scripts/release-notes.mjs            → build/release-notes.md
//   node scripts/release-notes.mjs --out f.md → f.md (the GitHub release text, in CI)
//
// electron-builder reads build/release-notes.md and writes it into latest.yml / latest-mac.yml,
// so the app's update card shows these exact notes. A release with no notes stops here.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const log = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8').replace(/\r\n/g, '\n').split('\n');

const start = log.findIndex((l) => new RegExp(`^##\\s+v?${version.replace(/\./g, '\\.')}(\\s|$)`).test(l.trim()));
if (start < 0) {
  console.error(`CHANGELOG.md has no "## ${version} - YYYY-MM-DD" section. Write the release notes first (docs/RELEASING.md).`);
  process.exit(1);
}
let end = log.findIndex((l, i) => i > start && /^##\s/.test(l.trim()));
if (end < 0) end = log.length;
const body = log.slice(start + 1, end).join('\n').trim();
if (!/^\s*[*-]\s+\*\*/m.test(body)) {
  console.error(`The ${version} section in CHANGELOG.md has no "* **Lead.** sentence" lines.`);
  process.exit(1);
}

const i = process.argv.indexOf('--out');
const out = i > 0 ? path.resolve(process.argv[i + 1]) : path.join(root, 'build', 'release-notes.md');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, `${body}\n`);
console.log(`release notes for ${version} → ${path.relative(root, out)}`);
