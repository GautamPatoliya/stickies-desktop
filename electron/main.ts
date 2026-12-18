import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, globalShortcut, ipcMain, Menu, screen, session, shell, Tray, dialog } from 'electron';
import { DataRoot } from '../shared/store';
import { completeNote, createNote, restoreNote, snoozeNote, snoozeUntil } from '../shared/notes';
import { describeWhen } from '../shared/parse';
import { firstLine } from '../shared/lines';
import type { Note, NoteDraft, Settings } from '../shared/types';
import { AppState, broadcast } from './state';
import { startScheduler } from './scheduler';
import { watchPresence } from './presence';
import { holdFor, type HoldReason, type PresenceSignals } from '../shared/hold';
import { readDaybookProfile } from './daybook';
import { registerExtras } from './extras';
import { TrayFace } from './tray-face';
import { checkForUpdates, getUpdateState, installUpdate, justUpdated, lookAgainSoon, onUpdateState, readChangelog, setDesk, setupUpdater, updateLater } from './updater';
import { isOffer } from '../shared/update-rules';
import { feedbackGmailUrl } from '../shared/feedback';
import { hasRendererExport, rendererOutDir, startStaticServer, UI_PORT } from './static-server';

const isDev = process.env.ELECTRON_DEV === '1';
const CAPTURE_SHORTCUT = 'CommandOrControl+Shift+Space';

let state: AppState;

/** Opens Gmail in the browser with the feedback email already written, ready for their words. */
function openFeedback() {
  const os =
    process.platform === 'darwin'
      ? `macOS ${process.getSystemVersion()}`
      : process.platform === 'win32'
        ? `Windows ${process.getSystemVersion()}`
        : `${process.platform} ${process.getSystemVersion()}`;
  return shell.openExternal(feedbackGmailUrl({ name: state.settings.name, version: app.getVersion(), os }));
}
let baseUrl = `http://127.0.0.1:${UI_PORT}`;
let wall: BrowserWindow | null = null;
let overlay: BrowserWindow | null = null;
let capture: BrowserWindow | null = null;
let tray: Tray | null = null;
let face: TrayFace | null = null;
let quitting = false;
let shortcutOk = false;

const preload = path.join(__dirname, 'preload.js');
const asset = (f: string) => path.join(__dirname, 'assets', f);
const TRAY_DIR = path.join(__dirname, 'assets', 'tray');
const route = (r: string) => `${baseUrl}${r}`;

// test runs can point at a throwaway data folder: STICKIES_USER_DATA=/tmp/x electron .
if (process.env.STICKIES_USER_DATA) app.setPath('userData', process.env.STICKIES_USER_DATA);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => openWall());
}

/* ---------------- windows ---------------- */

function openWall(r?: string) {
  lookAgainSoon();
  const target = r ?? (state.settings.onboarded ? '/' : '/onboarding/');
  if (wall && !wall.isDestroyed()) {
    if (r) void wall.loadURL(route(r));
    wall.show();
    wall.focus();
    return;
  }
  wall = new BrowserWindow({
    width: 1240,
    height: 820,
    // narrow enough to keep beside your work, like a strip of notes
    minWidth: 420,
    minHeight: 520,
    show: false,
    title: 'Stickies',
    backgroundColor: '#faf7f1',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    autoHideMenuBar: true,
    icon: asset(process.platform === 'darwin' ? 'app-icon.png' : 'app-icon-win.png'),
    webPreferences: { preload, contextIsolation: true, spellcheck: false },
  });
  void wall.loadURL(route(target));
  wall.once('ready-to-show', () => wall?.show());
  // the rail leaves room for the traffic lights; in full screen they're hidden, so tell the page
  const sendFs = () => wall?.webContents.send('window:fullscreen', wall.isFullScreen());
  wall.on('enter-full-screen', sendFs);
  wall.on('leave-full-screen', sendFs);
  wall.webContents.on('did-finish-load', sendFs);
  wall.on('focus', syncOffer);
  wall.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      wall?.hide();
    }
  });
}

/**
 * Electron 35.5–37.2 on Windows paints a phantom native title bar on transparent
 * frameless windows when they blur (https://github.com/electron/electron/issues/47946).
 * Re-asserting maximizable:false on blur clears it; keep those flags off at create too.
 */
function killPhantomTitleBar(win: BrowserWindow) {
  if (process.platform !== 'win32' || win.isDestroyed()) return;
  win.setMaximizable(false);
  win.setMinimizable(false);
}

/** One transparent click-through layer over the main screen; notes live on it. */
function createOverlay() {
  const { workArea } = screen.getPrimaryDisplay();
  overlay = new BrowserWindow({
    ...workArea,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    maximizable: false,
    minimizable: false,
    hasShadow: false,
    skipTaskbar: true,
    focusable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    show: false,
    title: '',
    backgroundColor: '#00000000',
    // notes arrive with no click first, so their (optional) sounds must not wait for a gesture
    webPreferences: {
      preload,
      contextIsolation: true,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
      spellcheck: false,
    },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.setIgnoreMouseEvents(true, { forward: true });
  overlay.on('blur', () => killPhantomTitleBar(overlay!));
  overlay.on('show', () => killPhantomTitleBar(overlay!));
  void overlay.loadURL(route('/overlay/'));
  screen.on('display-metrics-changed', () => overlay?.setBounds(screen.getPrimaryDisplay().workArea));
}

let signals: PresenceSignals = { presenting: false, focus: false };
let hold: HoldReason | null = null;

/** Recomputes why notes are holding back; tells every window when it changes. */
function syncHold() {
  const next = holdFor(new Date(), state.settings, signals);
  if (next === hold) return;
  hold = next;
  broadcast('presence:changed', hold);
  refreshTray();
}

/**
 * A new version shows in the window if that's where you are. If not (Stickies starts hidden and
 * mostly stays in the tray), it lands on the desktop like any other note until the window has shown it.
 */
let offerSeen: string | null = null;
function syncOffer() {
  const u = getUpdateState();
  const offer = isOffer(u) && state.settings.onboarded;
  if (u.later) offerSeen = null;
  if (offer && wall && !wall.isDestroyed() && wall.isVisible() && wall.isFocused()) offerSeen = u.next!;
  const desk = offer && offerSeen !== u.next;
  if (desk === u.desk) return;
  setDesk(desk);
  syncOverlay();
}

function syncOverlay() {
  if (!overlay || overlay.isDestroyed()) return;
  // the overlay itself decides how to show held notes (hidden while presenting, edge tab in quiet / focus)
  const hasDue = state.notes.some((n) => n.state === 'due');
  if (hasDue || getUpdateState().desk) {
    if (!overlay.isVisible()) overlay.showInactive();
    killPhantomTitleBar(overlay);
  }
  // The last due note is already gone from the list when Done or Snooze runs,
  // but the overlay still has to play that note's exit. It hides itself after the exit finishes.
}

function createCapture() {
  capture = new BrowserWindow({
    width: 420,
    height: 360,
    show: false,
    transparent: true,
    frame: false,
    resizable: false,
    movable: true,
    maximizable: false,
    minimizable: false,
    hasShadow: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    fullscreenable: false,
    title: '',
    backgroundColor: '#00000000',
    webPreferences: { preload, contextIsolation: true, backgroundThrottling: false, spellcheck: false },
  });
  capture.setAlwaysOnTop(true, 'pop-up-menu');
  capture.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  void capture.loadURL(route('/capture/'));
  capture.on('blur', () => {
    killPhantomTitleBar(capture!);
    capture?.webContents.send('capture:dismiss');
  });
  capture.on('show', () => killPhantomTitleBar(capture!));
}

/** A blank note slides up right where you are. */
function openCapture() {
  if (!capture || capture.isDestroyed()) createCapture();
  const c = capture!;
  const already = c.isVisible();
  // Only re-anchor under the cursor when opening from hidden. Keep the user's drag when refocusing.
  if (!already) {
    const p = screen.getCursorScreenPoint();
    const { workArea: a } = screen.getDisplayNearestPoint(p);
    const [w, h] = c.getSize();
    const x = Math.min(Math.max(p.x - w / 2, a.x + 8), a.x + a.width - w - 8);
    const y = Math.min(Math.max(p.y - 60, a.y + 8), a.y + a.height - h - 8);
    c.setPosition(Math.round(x), Math.round(y));
  }
  // Tell the renderer first so phase=open paints at opacity 0 before the window appears.
  c.webContents.send('capture:open', { paper: state.settings.defaultPaper });
  if (already) {
    c.focus();
    return;
  }
  // One frame later: avoid the first-open flash of an empty remounting sheet.
  setImmediate(() => {
    if (!capture || capture.isDestroyed()) return;
    capture.show();
    capture.focus();
  });
}

/* ---------------- tray ---------------- */

function nextNote(): Note | undefined {
  return state.notes
    .filter((n) => n.state === 'waiting' && n.dueAt)
    .sort((a, b) => +new Date(a.dueAt!) - +new Date(b.dueAt!))[0];
}

function refreshTray() {
  if (!tray) return;
  const nx = nextNote();
  const paused = !!state.settings.pausedUntil && new Date(state.settings.pausedUntil) > new Date();
  face?.setState({ asleep: paused || hold !== null, due: state.notes.some((n) => n.state === 'due') });
  const label = nx ? `next · ${firstLine(nx.text)} · ${describeWhen(new Date(nx.dueAt!), { kind: 'none' })}` : 'nothing coming up';
  const held = hold === 'presenting' ? ', holding notes while you present' : hold === 'focus' ? ', Focus is on' : '';
  tray.setToolTip(`Stickies, ${label}${held}`);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label, enabled: false },
      { type: 'separator' },
      { label: 'New note', accelerator: shortcutOk ? CAPTURE_SHORTCUT : undefined, click: openCapture },
      { label: 'Open Stickies', click: () => openWall() },
      { type: 'separator' },
      paused
        ? { label: 'Resume notes', click: () => state.setSettings({ pausedUntil: null }) }
        : {
            label: 'Pause notes for 1 hour (presenting)',
            click: () => state.setSettings({ pausedUntil: new Date(Date.now() + 3600_000).toISOString() }),
          },
      { type: 'separator' },
      ...updateMenu(),
      { label: 'Send feedback', click: () => void openFeedback() },
      { type: 'separator' },
      { label: 'Quit Stickies', click: () => { quitting = true; app.quit(); } },
    ]),
  );
}

/** The tray says when a new version is waiting, since Stickies often runs with no window open. */
function updateMenu(): Electron.MenuItemConstructorOptions[] {
  const u = getUpdateState();
  const open = () => openWall('/updates/');
  if (u.phase === 'ready') return [{ label: `Restart to update to ${u.next}`, click: () => void installUpdate() }, { label: 'What’s new…', click: open }];
  if (u.phase === 'downloading') return [{ label: `Downloading ${u.next}… ${u.percent ?? 0}%`, click: open }];
  if (u.phase === 'available') return [{ label: `Get Stickies ${u.next}…`, click: () => openWall() }];
  return [{ label: 'Check for updates…', click: () => { openWall('/updates/'); void checkForUpdates(); } }];
}

/* ---------------- ipc ---------------- */

function registerIpc() {
  ipcMain.handle('notes:list', () => state.notes);
  ipcMain.handle('presence:get', () => hold);
  ipcMain.handle('notes:create', (_e, d: NoteDraft) => {
    const note = createNote(d, state.settings);
    state.setNotes((l) => [...l, note]);
    face?.stuck();
    return note;
  });
  ipcMain.handle('notes:update', (_e, p: { id: string; patch: Partial<Note> }) =>
    state.updateNote(p.id, (n) => ({ ...n, ...p.patch })),
  );
  ipcMain.handle('notes:done', (_e, id: string) => state.updateNote(id, (n) => completeNote(n, state.settings)));
  ipcMain.handle('notes:snooze', (_e, p: { id: string; minutes?: number; at?: string }) =>
    state.updateNote(p.id, (n) => (p.at ? snoozeUntil(n, new Date(p.at)) : snoozeNote(n, p.minutes ?? 15))),
  );
  ipcMain.handle('notes:restore', (_e, id: string) => state.updateNote(id, (n) => restoreNote(n, state.settings)));
  ipcMain.handle('notes:delete', (_e, id: string) => state.setNotes((l) => l.filter((n) => n.id !== id)));

  ipcMain.handle('settings:get', () => state.settings);
  ipcMain.handle('settings:set', (_e, patch: Partial<Settings>) => {
    state.setSettings(patch);
    if ('launchAtLogin' in patch) applyLoginItem();
    return state.settings;
  });

  ipcMain.handle('daybook:profile', () => readDaybookProfile());
  ipcMain.handle('app:info', () => ({ version: app.getVersion(), shortcutOk, platform: process.platform }));
  ipcMain.handle('app:openWall', (_e, r?: string) => openWall(r));
  ipcMain.handle('app:feedback', () => openFeedback());

  const applyOverlayHover = (over: boolean) => {
    overlay?.setIgnoreMouseEvents(!over, { forward: true });
    // A non-focusable overlay drops the press on Windows, so Done / Snooze never see it.
    // Allow focus while the pointer is over a note; the click itself takes focus.
    if (over) overlay?.setFocusable(true);
    // give keyboard back to whatever the user was in once the mouse leaves the notes
    if (!over && overlay?.isFocusable()) {
      overlay.setFocusable(false);
      killPhantomTitleBar(overlay);
    }
  };
  // Applied before the press that follows the pointer entering a note.
  ipcMain.on('overlay:hover-sync', (e, over: boolean) => {
    applyOverlayHover(over);
    e.returnValue = true;
  });
  // The sync message already applied this state. Applying it again later can
  // restore an older hover and make the overlay ignore the mouse while the pointer is on a note.
  ipcMain.handle('overlay:hover', () => undefined);
  const overlayCursorPoint = () => {
    if (!overlay || overlay.isDestroyed()) return null;
    const point = screen.getCursorScreenPoint();
    const bounds = overlay.getBounds();
    return { x: point.x - bounds.x, y: point.y - bounds.y };
  };
  // Sync path for the overlay hit-test loop — avoids async invoke queue/microtask cost every tick.
  ipcMain.on('overlay:cursor-sync', (e) => {
    e.returnValue = overlayCursorPoint();
  });
  ipcMain.handle('overlay:cursor', () => overlayCursorPoint());
  // only after a click on a note: lets D / S / 1-3 / Esc work without notes ever stealing focus on arrival
  ipcMain.handle('overlay:focus', () => {
    overlay?.setFocusable(true);
    overlay?.focus();
    if (overlay) killPhantomTitleBar(overlay);
  });
  ipcMain.handle('overlay:idle', () => {
    overlay?.setIgnoreMouseEvents(true, { forward: true });
    overlay?.setFocusable(false);
    overlay?.hide();
  });
  ipcMain.handle('capture:open', () => openCapture());
  ipcMain.handle('capture:hide', () => capture?.hide());
  // Manual move: -webkit-app-region:drag is unreliable on transparent windows that use CSS transforms.
  ipcMain.on('capture:move-sync', (e, pos: { x: number; y: number }) => {
    if (!capture || capture.isDestroyed() || !pos) {
      e.returnValue = false;
      return;
    }
    const { workArea } = screen.getDisplayNearestPoint({ x: pos.x, y: pos.y });
    const [w, h] = capture.getSize();
    const x = Math.min(Math.max(pos.x, workArea.x), workArea.x + workArea.width - w);
    const y = Math.min(Math.max(pos.y, workArea.y), workArea.y + workArea.height - h);
    capture.setPosition(Math.round(x), Math.round(y));
    e.returnValue = true;
  });

  ipcMain.handle('updates:state', () => getUpdateState());
  ipcMain.handle('updates:check', () => checkForUpdates().then(getUpdateState));
  ipcMain.handle('updates:install', () => {
    const r = installUpdate();
    // the installer needs every window gone: let the wall close instead of hiding
    if (r.ok && getUpdateState().phase === 'ready' && app.isPackaged) quitting = true;
    return r;
  });
  ipcMain.handle('updates:later', () => updateLater());
  ipcMain.handle('updates:show', () => openWall());
  ipcMain.handle('updates:welcomed', () => justUpdated(undefined));
  // Mac: the old app must be closed before the new one can replace it in Applications
  ipcMain.handle('updates:quit', () => {
    quitting = true;
    app.quit();
  });
  ipcMain.handle('updates:changelog', () => readChangelog());
  registerExtras(() => state);
}

function applyLoginItem() {
  // only the installed app registers itself; never a dev or test run
  if (!app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: state.settings.launchAtLogin, openAsHidden: true, args: ['--hidden'] });
}

function openedHidden() {
  return process.argv.includes('--hidden') || app.getLoginItemSettings().wasOpenedAtLogin;
}

/* ---------------- boot ---------------- */

/** Drop cached UI files once per app version so an update cannot keep serving the previous build's flight payloads. */
async function refreshUiCacheAfterUpdate(): Promise<string | undefined> {
  const stampPath = path.join(app.getPath('userData'), 'ui-cache-version');
  const version = app.getVersion();
  let stamped = '';
  try {
    stamped = fs.readFileSync(stampPath, 'utf8').trim();
  } catch {
    stamped = '';
  }
  if (stamped === version) return undefined;
  await session.defaultSession.clearCache();
  fs.writeFileSync(stampPath, version, 'utf8');
  return stamped || undefined;
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  const cameFrom = await refreshUiCacheAfterUpdate();
  if (process.platform === 'darwin') app.dock?.setIcon(asset('app-icon.png'));
  state = new AppState(new DataRoot(app.getPath('userData')));

  if (!isDev) {
    const out = rendererOutDir();
    if (!hasRendererExport(out)) {
      dialog.showErrorBox('Stickies UI is missing', `No UI found at:\n${out}\n\nRun npm run build first.`);
      app.quit();
      return;
    }
    const server = await startStaticServer(out);
    baseUrl = `http://127.0.0.1:${server.port}`;
  }

  registerIpc();
  createOverlay();
  createCapture();
  tray = new Tray(TrayFace.image(TRAY_DIR));
  face = new TrayFace(tray, TRAY_DIR);
  if (process.platform !== 'darwin') tray.on('click', () => openWall());

  shortcutOk = globalShortcut.register(CAPTURE_SHORTCUT, openCapture);
  if (!shortcutOk) console.warn(`Could not register ${CAPTURE_SHORTCUT}; another app uses it.`);

  // a note that just became due makes the ghost hop (once per note)
  let dueBefore = new Set(state.notes.filter((n) => n.state === 'due').map((n) => n.id));
  state.onChange(() => {
    const dueNow = new Set(state.notes.filter((n) => n.state === 'due').map((n) => n.id));
    if ([...dueNow].some((id) => !dueBefore.has(id))) face?.landed();
    dueBefore = dueNow;
    syncHold();
    syncOverlay();
    refreshTray();
  });
  const stopPresence = watchPresence((sig) => {
    signals = sig;
    syncHold();
  });
  app.on('will-quit', stopPresence);
  setInterval(syncHold, 30_000); // quiet hours start and end on the clock
  startScheduler(state);
  syncOverlay();
  refreshTray();
  setInterval(refreshTray, 60_000);
  applyLoginItem();
  onUpdateState(() => {
    refreshTray();
    syncOffer();
  });
  if (cameFrom && state.settings.onboarded) justUpdated(cameFrom);
  setupUpdater();

  if (!state.settings.onboarded || !openedHidden()) openWall();
});

app.on('before-quit', () => {
  quitting = true;
});
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  face?.dispose();
});
// Lives in the tray: closing windows never quits.
app.on('window-all-closed', () => undefined);
app.on('activate', () => openWall());
