import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, clipboard, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron';
import { safeLink } from '../shared/extras';
import { normalizeNote, normalizeSettings } from '../shared/store';
import type { Note, Settings } from '../shared/types';
import type { AppState } from './state';

/** Links, note pictures, backup and restore. */

type Rect = { x: number; y: number; width: number; height: number };
type Backup = { app: 'stickies'; version: 1; exportedAt: string; notes: Note[]; settings: Settings };

const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'note';

function readBackup(file: string): Backup | string {
  try {
    if (fs.statSync(file).size > 20 * 1024 * 1024) return 'that file is too big to be a stickies backup';
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<Backup>;
    if (raw?.app !== 'stickies' || !Array.isArray(raw.notes)) return "that file isn’t a stickies backup";
    const notes = raw.notes
      .filter((n): n is Note => !!n && typeof n.id === 'string' && typeof n.text === 'string')
      .map((n) => normalizeNote(n));
    return { app: 'stickies', version: 1, exportedAt: String(raw.exportedAt ?? ''), notes, settings: normalizeSettings(raw.settings ?? null) };
  } catch {
    return "that file couldn’t be read as a stickies backup";
  }
}

export function registerExtras(getState: () => AppState) {
  let pending: Backup | null = null;

  ipcMain.handle('app:openLink', (_e, url: string) => {
    const ok = safeLink(url);
    if (ok) void shell.openExternal(ok);
    return !!ok;
  });

  // a picture of one note, straight from the window, so it looks exactly like it does on the wall
  ipcMain.handle('note:image', async (e: IpcMainInvokeEvent, p: { rect: Rect; mode: 'copy' | 'save'; name: string }) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (!win) return { ok: false };
    const r = p.rect;
    const rect = { x: Math.max(0, Math.round(r.x)), y: Math.max(0, Math.round(r.y)), width: Math.round(r.width), height: Math.round(r.height) };
    if (rect.width < 10 || rect.height < 10) return { ok: false };
    const img = await win.webContents.capturePage(rect);
    if (p.mode === 'copy') {
      clipboard.writeImage(img);
      return { ok: true };
    }
    const res = await dialog.showSaveDialog(win, {
      title: 'Save note as a picture',
      defaultPath: path.join(app.getPath('downloads'), `${slug(p.name)}.png`),
      filters: [{ name: 'PNG image', extensions: ['png'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    fs.writeFileSync(res.filePath, img.toPNG());
    return { ok: true, path: res.filePath };
  });

  ipcMain.handle('data:export', async (e: IpcMainInvokeEvent) => {
    const state = getState();
    const win = BrowserWindow.fromWebContents(e.sender) ?? undefined;
    const opts = {
      title: 'Save a Stickies backup',
      defaultPath: path.join(app.getPath('documents'), `Stickies backup ${day()}.json`),
      filters: [{ name: 'Stickies backup', extensions: ['json'] }],
    };
    const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    const backup: Backup = { app: 'stickies', version: 1, exportedAt: new Date().toISOString(), notes: state.notes, settings: state.settings };
    fs.writeFileSync(res.filePath, JSON.stringify(backup, null, 2));
    return { ok: true, path: res.filePath, notes: state.notes.length };
  });

  // step 1: pick a file and say what's in it; nothing changes yet
  ipcMain.handle('data:pick', async (e: IpcMainInvokeEvent) => {
    pending = null;
    const win = BrowserWindow.fromWebContents(e.sender) ?? undefined;
    const opts = { title: 'Restore from a Stickies backup', properties: ['openFile' as const], filters: [{ name: 'Stickies backup', extensions: ['json'] }] };
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
    const b = readBackup(res.filePaths[0]);
    if (typeof b === 'string') return { ok: false, reason: b };
    pending = b;
    return { ok: true, notes: b.notes.filter((n) => n.state !== 'done').length, total: b.notes.length, exportedAt: b.exportedAt, current: getState().notes.filter((n) => n.state !== 'done').length };
  });

  // step 2: replace, after keeping a copy of what was here
  ipcMain.handle('data:restore', () => {
    const state = getState();
    if (!pending) return { ok: false };
    const safety = path.join(app.getPath('userData'), 'backups');
    fs.mkdirSync(safety, { recursive: true });
    const before: Backup = { app: 'stickies', version: 1, exportedAt: new Date().toISOString(), notes: state.notes, settings: state.settings };
    fs.writeFileSync(path.join(safety, `before-restore-${Date.now()}.json`), JSON.stringify(before));
    const b = pending;
    pending = null;
    state.setNotes(() => b.notes);
    // this computer's own choices stay: starting with the computer, onboarding
    state.setSettings({ ...b.settings, launchAtLogin: state.settings.launchAtLogin, onboarded: true });
    return { ok: true, notes: b.notes.length };
  });

  ipcMain.handle('data:cancel', () => {
    pending = null;
  });
}
