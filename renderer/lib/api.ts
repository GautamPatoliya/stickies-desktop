'use client';

import { useEffect, useState } from 'react';
import type { HoldReason } from '@shared/hold';
import { completeNote, createNote, restoreNote, snoozeNote, snoozeUntil } from '@shared/notes';
import { DEFAULT_SETTINGS, type DaybookProfile, type Note, type NoteDraft, type Settings, type UpdateState } from '@shared/types';

type Bridge = {
  platform: string;
  invoke: (channel: string, payload?: unknown) => Promise<unknown>;
  sendSync?: (channel: string, payload?: unknown) => unknown;
  on: (channel: string, listener: (...args: unknown[]) => void) => () => void;
};

export type PickResult = { ok: boolean; canceled?: boolean; reason?: string; notes?: number; total?: number; current?: number; exportedAt?: string };
export type SaveResult = { ok: boolean; canceled?: boolean; path?: string; notes?: number; mock?: boolean };
export type AppInfo = { version: string; shortcutOk: boolean; platform: string };
export type UpdateInfo = UpdateState;

declare global {
  interface Window {
    stickies?: Bridge;
  }
}

/* ---------- browser mock: lets screens run in a plain browser with fake data, never real userData ---------- */

function mockBridge(): Bridge {
  const now = Date.now();
  const at = (min: number) => new Date(now + min * 60_000).toISOString();
  let settings: Settings = { ...DEFAULT_SETTINGS, name: 'gautam', onboarded: true };
  const seed: NoteDraft[] = [
    { text: 'submit the design review', dueAt: at(12), repeat: { kind: 'none' }, color: 'butter' },
    { text: 'drink water', dueAt: at(100), repeat: { kind: 'interval', minutes: 120 } },
    { text: 'reply to the client thread', dueAt: at(160), repeat: { kind: 'none' }, paper: 'notebook' },
    { text: '1:1 prep for friday', dueAt: at(240), repeat: { kind: 'none' }, color: 'lilac' },
    { text: "write tomorrow's top 3", dueAt: at(400), repeat: { kind: 'workdays' }, paper: 'grid' },
    { text: 'submit expense claims', dueAt: at(60 * 60), repeat: { kind: 'none' }, paper: 'kraft' },
    { text: 'quarterly goals check-in', dueAt: at(60 * 90), repeat: { kind: 'none' }, paper: 'card' },
    { text: 'tidy up the onboarding doc', dueAt: null, repeat: { kind: 'none' }, paper: 'sticky' },
    { text: 'review the checkout PR', dueAt: at(75), repeat: { kind: 'none' }, color: 'sky', link: 'https://github.com/acme/shop/pull/482' },
    { text: 'release prep', dueAt: at(60 * 26), repeat: { kind: 'none' }, paper: 'notebook', items: [{ text: 'tag the build', done: true }, { text: 'update the changelog', done: false }, { text: 'tell the team', done: false }] },
  ];
  let notes: Note[] = seed.map((d) => createNote(d, settings));
  // a few days of history so the habits screen has stamps to show (mock only)
  const ago = (d: number) => { const x = new Date(now - d * 86_400_000); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  notes = notes.map((n) => (n.text === 'drink water' ? { ...n, doneDays: [ago(5), ago(3), ago(2), ago(1)] } : n.text.startsWith('write tomorrow') ? { ...n, doneDays: [ago(6)] } : n.text.startsWith('reply to the client') ? { ...n, createdAt: new Date(now - 4 * 86_400_000).toISOString() } : n.text.startsWith('tidy up') ? { ...n, createdAt: new Date(now - 6 * 86_400_000).toISOString() } : n));
  // water counted through the day, a list that keeps its lines, and finished notes to look back at (mock only)
  const mins = (d: number, h: number) => { const x = new Date(now - d * 86_400_000); x.setHours(h, 12, 0, 0); return Math.floor(x.getTime() / 60_000); };
  notes = notes.map((n) => (n.text === 'drink water' ? { ...n, doneLog: [5, 3, 2, 1].flatMap((d) => [10, 12, 15, 17].slice(0, (d % 4) + 1).map((h) => mins(d, h))) } : n));
  notes.push(createNote({ text: 'Sprint plan:\n1. fix the login bug\n2. ship the checkout build\n3. tell QA', dueAt: null, repeat: { kind: 'none' } }, settings));
  ['send the weekly report', 'submit expense claims', 'Standup:\n1. login fix shipped\n2. checkout in review', 'follow up with design', 'share the roadmap deck'].forEach((text, i) => {
    const n = createNote({ text, dueAt: null, repeat: { kind: 'none' } }, settings);
    notes.push({ ...n, state: 'done', doneAt: new Date(mins(1 + ((i * 3) % 7), 11 + i) * 60_000).toISOString() });
  });
  // ?due=N previews N notes already on the desktop (mock only)
  const demoDue = Number(new URLSearchParams(location.search).get('due') ?? 0);
  // &gap=M sets the minutes between them (default 20); a small gap previews a pile
  const gap = Number(new URLSearchParams(location.search).get('gap') ?? 20);
  notes = notes.map((n, i) => (i < demoDue ? { ...n, state: 'due' as const, dueAt: at(-i * gap) } : n));
  const subs: Record<string, ((...a: unknown[]) => void)[]> = {};
  const emit = (ch: string, p: unknown) => (subs[ch] ?? []).forEach((f) => f(p));
  const setNotes = (n: Note[]) => {
    notes = n;
    emit('notes:changed', notes);
  };
  const upd = (id: string, fn: (n: Note) => Note) => setNotes(notes.map((n) => (n.id === id ? fn(n) : n)));
  const handlers: Record<string, (p: any) => unknown> = {
    'notes:list': () => notes,
    // ?hold=quiet|focus|presenting previews held notes (mock only)
    'presence:get': () => new URLSearchParams(location.search).get('hold'),
    'notes:create': (d: NoteDraft) => {
      const n = createNote(d, settings);
      setNotes([...notes, n]);
      return n;
    },
    'notes:update': (p) => upd(p.id, (n) => ({ ...n, ...p.patch })),
    'notes:done': (id) => upd(id, (n) => completeNote(n, settings)),
    'notes:snooze': (p) => upd(p.id, (n) => (p.at ? snoozeUntil(n, new Date(p.at)) : snoozeNote(n, p.minutes ?? 15))),
    'notes:restore': (id) => upd(id, (n) => restoreNote(n, settings)),
    'notes:delete': (id) => setNotes(notes.filter((n) => n.id !== id)),
    'settings:get': () => settings,
    'settings:set': (patch) => {
      settings = { ...settings, ...patch };
      emit('settings:changed', settings);
      return settings;
    },
    'daybook:profile': () => ({ name: 'gautam', workingDays: [1, 2, 3, 4, 5, 6], workStartMin: 600, workEndMin: 1140 }),
    'app:info': () => ({ version: '0.1.0', shortcutOk: true, platform: 'browser' }),
    // a plain browser never updates: it says so instead of pretending to be up to date
    'updates:state': () => ({ phase: 'off', current: '0.1.0', platform: 'browser', canInstallInPlace: false, later: false, checking: false, desk: false }),
    'updates:check': () => ({ phase: 'off', current: '0.1.0', platform: 'browser', canInstallInPlace: false, later: false, checking: false, desk: false }),
    'updates:install': () => ({ ok: false, error: 'updates only run in the installed app.' }),
    'updates:later': () => undefined,
    'updates:show': () => undefined,
    'updates:welcomed': () => undefined,
    'updates:quit': () => undefined,
    'updates:changelog': async () => '',
    'app:openLink': (url: string) => {
      window.open(url, '_blank', 'noopener');
      return true;
    },
    // a browser can't photograph its own page: the real app does this from the window
    // in a plain browser the picture is still real: copied with the Clipboard API or downloaded
    'note:image': async (p: { png: Uint8Array; mode: 'copy' | 'save'; name: string }) => {
      const blob = new Blob([new Uint8Array(p.png)], { type: 'image/png' });
      if (p.mode === 'copy') {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          return { ok: true };
        } catch {
          return { ok: false };
        }
      }
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${p.name}.png` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      return { ok: true, path: `${p.name}.png` };
    },
    'data:export': () => {
      const blob = new Blob([JSON.stringify({ app: 'stickies', version: 1, exportedAt: new Date().toISOString(), notes, settings }, null, 2)], { type: 'application/json' });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'Stickies backup.json' });
      a.click();
      return { ok: true, path: 'Downloads', notes: notes.length };
    },
    'data:pick': () => ({ ok: true, notes: 12, total: 15, exportedAt: new Date(now - 6 * 86_400_000).toISOString(), current: notes.filter((n) => n.state !== 'done').length }),
    'data:restore': () => ({ ok: true, notes: notes.length }),
    'data:cancel': () => undefined,
  };
  return {
    platform: 'browser',
    invoke: async (ch, p) => handlers[ch]?.(p),
    on: (ch, fn) => {
      (subs[ch] ??= []).push(fn);
      return () => (subs[ch] = (subs[ch] ?? []).filter((f) => f !== fn));
    },
  };
}

let mock: Bridge | null = null;
function bridge(): Bridge {
  if (typeof window !== 'undefined' && window.stickies) return window.stickies;
  return (mock ??= mockBridge());
}

const call = <T,>(ch: string, p?: unknown) => bridge().invoke(ch, p) as Promise<T>;

export const api = {
  listNotes: () => call<Note[]>('notes:list'),
  createNote: (d: NoteDraft) => call<Note>('notes:create', d),
  updateNote: (id: string, patch: Partial<Note>) => call('notes:update', { id, patch }),
  done: (id: string) => call('notes:done', id),
  snooze: (id: string, minutes: number) => call('notes:snooze', { id, minutes }),
  snoozeUntil: (id: string, at: Date) => call('notes:snooze', { id, at: at.toISOString() }),
  restore: (id: string) => call('notes:restore', id),
  remove: (id: string) => call('notes:delete', id),
  getSettings: () => call<Settings>('settings:get'),
  setSettings: (p: Partial<Settings>) => call<Settings>('settings:set', p),
  daybookProfile: () => call<DaybookProfile | null>('daybook:profile'),
  info: () => call<AppInfo>('app:info'),
  openWall: (r?: string) => call('app:openWall', r),
  feedback: () => call('app:feedback'),
  overlayHover: (over: boolean) => {
    // Sync so the overlay stops ignoring the mouse before the press that follows the pointer entering a note.
    if (window.stickies?.sendSync) {
      window.stickies.sendSync('overlay:hover-sync', over);
      return Promise.resolve();
    }
    return call('overlay:hover', over);
  },
  overlayCursor: () => call<{ x: number; y: number } | null>('overlay:cursor'),
  /** Sync hit-test for the overlay poll — same coords as overlayCursor, no invoke round-trip. */
  overlayCursorSync: () => {
    if (window.stickies?.sendSync) {
      return window.stickies.sendSync('overlay:cursor-sync') as { x: number; y: number } | null;
    }
    return null;
  },
  overlayIdle: () => call('overlay:idle'),
  overlayFocus: () => call('overlay:focus'),
  presence: () => call('presence:get') as Promise<HoldReason | null>,
  pin: (id: string, pin: { x: number; y: number } | null) => call('notes:update', { id, patch: { pin } }),
  openCapture: () => call('capture:open'),
  hideCapture: () => call('capture:hide'),
  /** Move the quick-capture window (sync so drag stays under the pointer). */
  captureMove: (x: number, y: number) => {
    if (window.stickies?.sendSync) {
      window.stickies.sendSync('capture:move-sync', { x, y });
      return;
    }
  },
  updateState: () => call<UpdateInfo>('updates:state'),
  checkUpdates: () => call<UpdateInfo>('updates:check'),
  installUpdate: () => call<{ ok: boolean; error?: string }>('updates:install'),
  updateLater: () => call('updates:later'),
  /** open the window, where the update card is waiting */
  showUpdate: () => call('updates:show'),
  updateWelcomed: () => call('updates:welcomed'),
  quitForUpdate: () => call('updates:quit'),
  changelog: () => call<string>('updates:changelog'),
  openLink: (url: string) => call<boolean>('app:openLink', url),
  noteImage: (png: Uint8Array, mode: 'copy' | 'save', name: string) => call<SaveResult>('note:image', { png, mode, name }),
  exportData: () => call<SaveResult>('data:export'),
  pickBackup: () => call<PickResult>('data:pick'),
  restoreBackup: () => call<SaveResult>('data:restore'),
  cancelRestore: () => call('data:cancel'),
  on: (ch: string, fn: (...a: unknown[]) => void) => bridge().on(ch, fn),
};

export function useNotes(): Note[] {
  const [notes, setNotes] = useState<Note[]>([]);
  useEffect(() => {
    void api.listNotes().then(setNotes);
    return api.on('notes:changed', (n) => setNotes(n as Note[]));
  }, []);
  return notes;
}

export function useSettings(): Settings | null {
  const [s, setS] = useState<Settings | null>(null);
  useEffect(() => {
    void api.getSettings().then(setS);
    return api.on('settings:changed', (n) => setS(n as Settings));
  }, []);
  return s;
}

/** Why notes are holding back right now (presenting, focus, quiet) or null. */
export function usePresence(): HoldReason | null {
  const [h, setH] = useState<HoldReason | null>(null);
  useEffect(() => {
    void api.presence().then((v) => setH(v ?? null));
    return api.on('presence:changed', (v) => setH((v as HoldReason | null) ?? null));
  }, []);
  return h;
}

/** Re-render every `ms` so countdowns and "in 2h" labels stay true. */
export function useNow(ms = 15_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export const fmtTime = (d: Date) =>
  d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase();

export function relative(due: Date, now: Date): string {
  const mins = Math.round((due.getTime() - now.getTime()) / 60_000);
  if (mins <= 0) return 'now';
  if (mins < 60) return `in ${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `in ${h}h ${m}m` : `in ${h}h`;
}

export const minToHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const hhmmToMin = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};
