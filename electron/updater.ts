import fs from 'node:fs';
import path from 'node:path';
import { app, shell } from 'electron';
import { autoUpdater, type UpdateInfo } from 'electron-updater';
import type { UpdateState } from '../shared/types';
import { highlights, parseReleaseBody, releaseHtmlToMarkdown } from '../shared/changelog';
import { broadcast } from './state';

/**
 * Updates, the same way Daybook does them:
 * - check on every start and every 4 hours, one check at a time
 * - Windows downloads in the background; "restart & update" relaunches into the new version
 * - Mac builds are unsigned, so Squirrel.Mac can't swap them in place: we hand over the right .dmg
 *   and the one Terminal line that lets macOS open it. Never a fake install button.
 * - a package that already downloaded survives a later failed check (office VPN / proxy blips)
 *
 * STICKIES_UPDATE_PREVIEW=win|mac runs the whole flow against a pretend newer version, for trying the UI.
 */

const REPO = 'GautamPatoliya/stickies-desktop';
const RELEASES_URL = `https://github.com/${REPO}/releases/latest`;
const CHECK_EVERY = 4 * 60 * 60 * 1000;

const preview = process.env.STICKIES_UPDATE_PREVIEW === 'mac' || process.env.STICKIES_UPDATE_PREVIEW === 'win'
  ? (process.env.STICKIES_UPDATE_PREVIEW as 'mac' | 'win')
  : null;
const platform = preview ? (preview === 'mac' ? 'darwin' : 'win32') : process.platform;
const canInstallInPlace = platform !== 'darwin';
const active = () => app.isPackaged || preview !== null;

let state: UpdateState = {
  phase: 'idle',
  current: app.getVersion(),
  platform,
  canInstallInPlace,
  later: false,
};
let checking: Promise<void> | null = null;
const listeners = new Set<(s: UpdateState) => void>();

function set(patch: Partial<UpdateState>) {
  state = { ...state, ...patch };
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
    return 'couldn’t reach the update server. check your internet and try again.';
  }
  if (/404|latest(-mac)?\.yml|No published versions|Cannot find/i.test(raw)) {
    return 'no release to check against yet. try again later.';
  }
  if (/rate limit|403/i.test(raw)) return 'GitHub is busy right now. try again in a little while.';
  return 'something went wrong while checking. try again in a bit.';
}

/** The single way to check: the launch check, the 4-hour timer and the button all come here. */
export function checkForUpdates(): Promise<void> {
  if (!active()) {
    set({ phase: 'off' });
    return Promise.resolve();
  }
  if (checking) return checking;
  // a finished download stays ready; checking again would only hide it
  if (state.phase === 'ready' || state.phase === 'downloading') return Promise.resolve();
  set({ phase: 'checking', error: undefined });
  checking = (preview ? pretendCheck() : autoUpdater.checkForUpdates().then(() => undefined))
    .catch((err: Error) => failed(err))
    .finally(() => {
      checking = null;
      if (state.phase === 'checking') set({ phase: state.next ? 'available' : 'none' });
      set({ checkedAt: new Date().toISOString() });
    });
  return checking;
}

function failed(err: Error) {
  console.warn('[updates]', err.message);
  // a known newer version (or a finished download) stays on screen through a flaky check
  if (state.phase === 'ready') return set({ error: undefined });
  set({ phase: state.next && platform === 'darwin' ? 'available' : 'error', error: friendly(err.message) });
}

export function installUpdate(): { ok: boolean; error?: string } {
  if (platform === 'darwin') {
    void shell.openExternal(state.mac?.dmgUrl ?? RELEASES_URL);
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
  set({ later: true });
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

  autoUpdater.on('update-available', (info) =>
    set({ phase: canInstallInPlace ? 'downloading' : 'available', next: info.version, ...notesFrom(info), percent: 0, error: undefined }),
  );
  autoUpdater.on('update-not-available', () => {
    if (state.phase !== 'ready') set({ phase: 'none', next: undefined, intro: undefined, notes: undefined });
  });
  autoUpdater.on('download-progress', (p) => {
    if (state.phase === 'downloading') set({ percent: Math.round(p.percent) });
  });
  autoUpdater.on('update-downloaded', (info) =>
    set({ phase: 'ready', next: info.version, ...(notesFrom(info).notes ? notesFrom(info) : {}), percent: 100, error: undefined }),
  );
  autoUpdater.on('error', (err) => failed(err));

  if (!active()) {
    set({ phase: 'off' });
    return;
  }
  void checkForUpdates();
  setInterval(() => void checkForUpdates(), CHECK_EVERY);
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
