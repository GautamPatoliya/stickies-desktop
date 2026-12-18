import fs from 'node:fs';
import path from 'node:path';
import { app, powerMonitor, shell } from 'electron';
import { autoUpdater, type UpdateInfo } from 'electron-updater';
import type { UpdateState } from '../shared/types';
import { highlights, parseReleaseBody, releaseHtmlToMarkdown } from '../shared/changelog';
import { CHECK_EVERY, isLater, isStale, retryIn, tomorrow, type Later } from '../shared/update-rules';
import { broadcast } from './state';

/**
 * Updates, the same way Daybook does them:
 * - check on every start, then every 2 hours by the clock, after sleep, and when the window opens; a failed check
 *   tries again in a minute, then less often (shared/update-rules.ts)
 * - Windows downloads in the background; "restart & update" relaunches into the new version
 * - Mac builds are unsigned, so Squirrel.Mac can't swap them in place: we hand over the right .dmg
 *   and the one Terminal line that lets macOS open it. Never a fake install button.
 * - a package that already downloaded survives a later failed check (office VPN / proxy blips)
 *
 * STICKIES_UPDATE_PREVIEW=win|mac runs the whole flow against a pretend newer version, for trying the UI.
 * STICKIES_UPDATE_FEED=http://localhost:8000 (dev builds only) runs the real check against a folder with a latest*.yml.
 */

const REPO = 'GautamPatoliya/stickies-desktop';
const RELEASES_URL = `https://github.com/${REPO}/releases/latest`;
/** a check that hangs (captive portal, sleeping laptop) must not block every check after it */
const GIVE_UP_MS = 60_000;
const STALL_MS = 10 * 60_000;

const preview = process.env.STICKIES_UPDATE_PREVIEW === 'mac' || process.env.STICKIES_UPDATE_PREVIEW === 'win'
  ? (process.env.STICKIES_UPDATE_PREVIEW as 'mac' | 'win')
  : null;
const platform = preview ? (preview === 'mac' ? 'darwin' : 'win32') : process.platform;
const canInstallInPlace = platform !== 'darwin';
const feed = !app.isPackaged ? process.env.STICKIES_UPDATE_FEED : undefined;
const active = () => app.isPackaged || preview !== null || !!feed;

let state: UpdateState = {
  phase: 'idle',
  current: app.getVersion(),
  platform,
  canInstallInPlace,
  later: false,
  checking: false,
  desk: false,
};
let checking: Promise<void> | null = null;
let later: Later | null = null;
let failures = 0;
let lastGood: number | null = null;
let nextAt = 0;
/** the running download, so a stalled one can be dropped and tried again */
let download: { cancel: () => void; movedAt: number } | null = null;
const listeners = new Set<(s: UpdateState) => void>();

function set(patch: Partial<UpdateState>) {
  state = { ...state, ...patch };
  state.later = isLater(later, state.next, Date.now());
  if (state.next) Object.assign(state, links(state.next));
  broadcast('updates:state', state);
  listeners.forEach((f) => f(state));
}

/** Where to get a given version by hand. */
function links(version: string): Pick<UpdateState, 'mac' | 'setupUrl'> {
  const v = version.replace(/^v/, '');
  const base = `https://github.com/${REPO}/releases/download/v${v}`;
  if (platform === 'darwin') {
    const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
    return {
      mac: {
        dmgUrl: `${base}/Stickies-${v}-${arch}.dmg`,
        releasesUrl: RELEASES_URL,
        // clears the "downloaded from the internet" flag macOS puts on unsigned apps, then opens it
        command: 'xattr -cr /Applications/Stickies.app && open /Applications/Stickies.app',
      },
    };
  }
  return { setupUrl: `${base}/Stickies-Setup-${v}.exe` };
}

export function getUpdateState(): UpdateState {
  return state;
}

export function onUpdateState(f: (s: UpdateState) => void) {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** The new version's notes: from latest.yml (markdown, see scripts/release-notes.mjs) or GitHub's release page (HTML). */
function notesFrom(info: UpdateInfo): Pick<UpdateState, 'intro' | 'notes'> {
  const raw = Array.isArray(info.releaseNotes) ? info.releaseNotes.map((n) => n.note ?? '').join('\n') : info.releaseNotes ?? '';
  if (!raw.trim()) return { intro: undefined, notes: undefined };
  const body = parseReleaseBody(/<\/?[a-z][\s\S]*>/i.test(raw) ? releaseHtmlToMarkdown(raw) : raw);
  return { intro: body.intro || undefined, notes: highlights(body) };
}

function friendly(raw: string): string {
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ECONNRESET|EAI_AGAIN|net::|network|socket hang up/i.test(raw)) {
    return 'the update server didn’t answer. is the internet on?';
  }
  if (/404|latest(-mac)?\.yml|No published versions|Cannot find/i.test(raw)) {
    return 'there’s no release to check against yet.';
  }
  if (/rate limit|403/i.test(raw)) return 'GitHub is busy right now.';
  return 'something went wrong while checking.';
}

function schedule(ms: number) {
  nextAt = Date.now() + ms;
  set({ nextCheckAt: new Date(nextAt).toISOString() });
}

function withLimit<T>(p: Promise<T>): Promise<T> {
  return new Promise((ok, no) => {
    const t = setTimeout(() => no(new Error('ETIMEDOUT: the check took too long')), GIVE_UP_MS);
    p.then(ok, no).finally(() => clearTimeout(t));
  });
}

async function realCheck() {
  const r = await withLimit(autoUpdater.checkForUpdates());
  if (!r?.downloadPromise) return;
  const token = r.cancellationToken;
  const mine = { cancel: () => token?.cancel(), movedAt: Date.now() };
  download = mine;
  // its failure arrives through the 'error' event too
  r.downloadPromise.catch(() => undefined).finally(() => {
    if (download === mine) download = null;
  });
}

/** The single way to check: start, clock, wake-up, window and button all come here. */
export function checkForUpdates(): Promise<void> {
  if (!active()) {
    set({ phase: 'off' });
    return Promise.resolve();
  }
  if (checking) return checking;
  if (state.phase === 'downloading') return Promise.resolve();
  // a version already on offer stays on screen while it looks for an even newer one
  set({ checking: true, error: undefined, phase: state.next ? state.phase : 'checking' });
  checking = (preview ? pretendCheck() : realCheck())
    .then(() => {
      failures = 0;
      lastGood = Date.now();
      set({ checkedAt: new Date(lastGood).toISOString() });
      schedule(CHECK_EVERY);
    })
    .catch((err: Error) => failed(err))
    .finally(() => {
      checking = null;
      set({ checking: false, ...(state.phase === 'checking' ? { phase: 'none' as const } : {}) });
    });
  return checking;
}

function failed(err: Error) {
  console.warn('[updates]', err.message);
  failures += 1;
  // a known newer version stays on offer: ready to restart into, or to fetch by hand
  if (state.phase !== 'ready') set({ phase: state.next ? 'available' : 'error', error: friendly(err.message) });
  schedule(retryIn(failures));
}

/** Every few seconds, by the clock: a plain long timer stops counting while the laptop sleeps. */
function tick() {
  const now = Date.now();
  if (state.later !== isLater(later, state.next, now)) set({});
  if (state.phase === 'downloading' && download && now - download.movedAt > STALL_MS) {
    download.cancel();
    download = null;
    failed(new Error('ETIMEDOUT: the download stopped moving'));
    return;
  }
  if (now >= nextAt) void checkForUpdates();
}

/** The laptop woke up, or someone opened Stickies: look again if it has been a while. */
export function lookAgainSoon(delay = 0) {
  if (!active() || !isStale(lastGood, failures, Date.now())) return;
  setTimeout(() => isStale(lastGood, failures, Date.now()) && void checkForUpdates(), delay);
}

export function installUpdate(): { ok: boolean; error?: string } {
  if (platform === 'darwin') {
    if (!preview) void shell.openExternal(state.mac?.dmgUrl ?? RELEASES_URL);
    return { ok: true };
  }
  // the download wouldn't come by itself: fetch the installer in the browser
  if (state.phase === 'available') {
    void shell.openExternal(state.setupUrl ?? RELEASES_URL);
    return { ok: true };
  }
  if (state.phase !== 'ready') return { ok: false, error: 'the update hasn’t finished downloading yet.' };
  if (preview) return { ok: true };
  try {
    // not silent, run after: the installer applies quietly and Stickies opens again on the new version
    setImmediate(() => autoUpdater.quitAndInstall(false, true));
    return { ok: true };
  } catch (err) {
    console.warn('[updates] install failed', err);
    return { ok: false, error: 'couldn’t restart into the update. you can download the installer instead.' };
  }
}

export function updateLater() {
  if (state.next) later = { version: state.next, until: +tomorrow(new Date()) };
  set({});
}

/** First start on a new version: the window says so once, with what's in it. */
export function justUpdated(from: string | undefined) {
  set({ updatedFrom: from });
}

export function setDesk(desk: boolean) {
  if (state.desk !== desk) set({ desk });
}

/** CHANGELOG.md ships inside the app (it's in build.files), so the updates screen can show every version. */
export function readChangelog(): string {
  for (const p of [path.join(app.getAppPath(), 'CHANGELOG.md'), path.join(__dirname, '..', '..', 'CHANGELOG.md')]) {
    try {
      return fs.readFileSync(p, 'utf8');
    } catch {
      /* next */
    }
  }
  return '';
}

export function setupUpdater() {
  autoUpdater.logger = console;
  // Mac: nothing to download in-app (it couldn't be installed); Windows: fetch quietly, install on restart
  autoUpdater.autoDownload = canInstallInPlace;
  autoUpdater.autoInstallOnAppQuit = canInstallInPlace;

  if (feed) {
    autoUpdater.forceDevUpdateConfig = true;
    autoUpdater.setFeedURL({ provider: 'generic', url: feed });
  }

  autoUpdater.on('update-available', (info) => {
    // already downloaded: it stays ready, no second round of progress
    if (state.phase === 'ready' && state.next === info.version) return;
    set({ phase: canInstallInPlace ? 'downloading' : 'available', next: info.version, ...notesFrom(info), percent: 0, error: undefined });
  });
  autoUpdater.on('update-not-available', () => {
    if (state.phase !== 'ready') set({ phase: 'none', next: undefined, intro: undefined, notes: undefined });
  });
  autoUpdater.on('download-progress', (p) => {
    if (download) download.movedAt = Date.now();
    if (state.phase === 'downloading') set({ percent: Math.round(p.percent) });
  });
  autoUpdater.on('update-downloaded', (info) =>
    set({ phase: 'ready', next: info.version, ...(notesFrom(info).notes ? notesFrom(info) : {}), percent: 100, error: undefined }),
  );
  // a failed check is handled by the check itself; this is for downloads, which run on after it
  autoUpdater.on('error', (err) => {
    if (state.phase === 'downloading') failed(err);
  });

  if (!active()) {
    set({ phase: 'off' });
    return;
  }
  void checkForUpdates();
  setInterval(tick, 15_000);
  // Wi-Fi needs a moment after waking up
  powerMonitor.on('resume', () => lookAgainSoon(15_000));
  powerMonitor.on('unlock-screen', () => lookAgainSoon(5_000));
}

/* ---------- preview: a pretend newer version, so the whole flow can be tried in a dev build ---------- */

function bump(v: string) {
  const [a, b] = v.split('.').map(Number);
  return `${a}.${(b || 0) + 1}.0`;
}

function pretendCheck(): Promise<void> {
  const next = bump(app.getVersion());
  const { intro, notes } = notesFrom({
    version: next,
    releaseNotes: [
      'A calmer morning, and notes that know about month ends.',
      '### Highlights',
      '* **Month-end repeats.** "submit expenses last working day" repeats on the last working day of each month.',
      '* **Remembers your paper.** The composer starts on the paper and colour you used last.',
      '* **Fixed: a double landing.** A snoozed note could land twice after the laptop woke up.',
    ].join('\n'),
  } as UpdateInfo);
  return new Promise((done) => {
    setTimeout(() => {
      if (!canInstallInPlace) {
        set({ phase: 'available', next, intro, notes });
        return done();
      }
      set({ phase: 'downloading', next, intro, notes, percent: 0 });
      done();
      let pct = 0;
      const tick = setInterval(() => {
        pct = Math.min(100, pct + 4 + Math.round(Math.random() * 7));
        if (pct < 100) return set({ percent: pct });
        clearInterval(tick);
        set({ phase: 'ready', percent: 100 });
      }, 450);
    }, 1400);
  });
}
