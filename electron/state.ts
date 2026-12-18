import { BrowserWindow } from 'electron';
import { DataRoot } from '../shared/store';
import { toWholeDay } from '../shared/sense';
import type { Note, Settings } from '../shared/types';

type Listener = () => void;

/** Single source of truth in the main process; every change is saved and pushed to all windows. */
export class AppState {
  notes: Note[];
  settings: Settings;
  private listeners: Listener[] = [];

  constructor(private data: DataRoot) {
    this.notes = data.readNotes();
    this.settings = data.readSettings();
    this.openDay();
  }

  /** Once: habits saved as "work hours" move to the whole day, quiet hours aside. */
  openDay() {
    if (this.settings.wholeDay) return;
    this.notes = toWholeDay(this.notes, this.settings);
    this.settings = { ...this.settings, wholeDay: true };
    this.data.writeNotes(this.notes);
    this.data.writeSettings(this.settings);
  }

  onChange(fn: Listener) {
    this.listeners.push(fn);
  }

  setNotes(update: (notes: Note[]) => Note[]) {
    this.notes = update(this.notes);
    this.data.writeNotes(this.notes);
    broadcast('notes:changed', this.notes);
    this.listeners.forEach((l) => l());
  }

  updateNote(id: string, fn: (n: Note) => Note) {
    this.setNotes((list) => list.map((n) => (n.id === id ? fn(n) : n)));
  }

  setSettings(patch: Partial<Settings>) {
    this.settings = { ...this.settings, ...patch };
    this.data.writeSettings(this.settings);
    broadcast('settings:changed', this.settings);
    this.listeners.forEach((l) => l());
  }
}

export function broadcast(channel: string, payload: unknown) {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send(channel, payload);
  }
}
