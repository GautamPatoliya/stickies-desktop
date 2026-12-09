import { app, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import type { UpdateState } from '../shared/types';
import { broadcast } from './state';

const RELEASES_URL = 'https://github.com/GautamPatoliya/stickies-desktop/releases/latest';
// Mac builds are unsigned: Squirrel.Mac cannot install them in place, so on Mac we
// say "download the new version" instead of pretending to auto-install (same rule as Daybook).
const canInstallInPlace = process.platform !== 'darwin';

let state: UpdateState = { status: 'idle' };
let checking: Promise<void> | null = null;

function set(next: UpdateState) {
  state = next;
  broadcast('updates:state', state);
}

export function getUpdateState() {
  return { ...state, version: app.getVersion(), canInstallInPlace } as UpdateState & {
    version: string;
    canInstallInPlace: boolean;
  };
}

export function checkForUpdates(): Promise<void> {
  if (!app.isPackaged) {
    set({ status: 'none' });
    return Promise.resolve();
  }
  if (checking) return checking;
  set({ status: 'checking' });
  checking = autoUpdater
    .checkForUpdates()
    .then(() => undefined)
    .catch((err: Error) => set({ status: 'error', message: err.message }))
    .finally(() => {
      checking = null;
    });
  return checking;
}

export function installUpdate() {
  if (state.status === 'ready' && canInstallInPlace) autoUpdater.quitAndInstall();
  else void shell.openExternal(RELEASES_URL);
}

export function setupUpdater() {
  autoUpdater.logger = console;
  autoUpdater.autoDownload = canInstallInPlace;
  autoUpdater.autoInstallOnAppQuit = canInstallInPlace;
  autoUpdater.on('update-available', (info) => set({ status: canInstallInPlace ? 'downloading' : 'available', version: info.version }));
  autoUpdater.on('update-not-available', () => set({ status: 'none' }));
  autoUpdater.on('download-progress', (p) => {
    if (state.status === 'downloading') set({ ...state, percent: Math.round(p.percent) });
  });
  autoUpdater.on('update-downloaded', (info) => set({ status: 'ready', version: info.version }));
  autoUpdater.on('error', (err) => set({ status: 'error', message: err.message }));

  void checkForUpdates();
  if (app.isPackaged) setInterval(() => void checkForUpdates(), 4 * 60 * 60 * 1000);
}
