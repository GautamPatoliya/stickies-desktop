import fs from 'node:fs';
import path from 'node:path';
import { COLORS, DEFAULT_SETTINGS, HOLDS, PAPERS, type Note, type NoteLook, type Settings } from './types';
import { legacyHold, randomLook } from './look';
import { STICKERS } from './stickers';
import { normalizeItems, safeLink } from './extras';

interface NotesFile {
  version: 1;
  notes: Note[];
}

/** Local data folder: <userData>/data/{settings,notes}.json. Main process only. */
export class DataRoot {
  constructor(readonly root: string) {
    fs.mkdirSync(this.dir, { recursive: true });
  }
  get dir() {
    return path.join(this.root, 'data');
  }
  private file(name: string) {
    return path.join(this.dir, name);
  }
  private read<T>(name: string): T | null {
    try {
      return JSON.parse(fs.readFileSync(this.file(name), 'utf8')) as T;
    } catch {
      return null;
    }
  }
  /** Atomic write: tmp file + rename, so a crash never leaves half a JSON file. */
  private write(name: string, data: unknown) {
    const target = this.file(name);
    const tmp = `${target}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, target);
  }

  readSettings(): Settings {
    return normalizeSettings(this.read<Partial<Settings>>('settings.json'));
  }
  writeSettings(s: Settings) {
    this.write('settings.json', s);
  }
  readNotes(): Note[] {
    const f = this.read<NotesFile>('notes.json');
    return Array.isArray(f?.notes) ? f.notes.map(normalizeNote) : [];
  }
  writeNotes(notes: Note[]) {
    this.write('notes.json', { version: 1, notes } satisfies NotesFile);
  }
}

export function normalizeSettings(raw: Partial<Settings> | null): Settings {
  const s = { ...DEFAULT_SETTINGS, ...(raw ?? {}) };
  if (!Array.isArray(s.workingDays)) s.workingDays = DEFAULT_SETTINGS.workingDays;
  if (!PAPERS.includes(s.defaultPaper)) s.defaultPaper = 'sticky';
  if (typeof s.doodles !== 'boolean') s.doodles = true;
  if (typeof s.learn !== 'boolean') s.learn = true;
  if (!Number.isFinite(s.learnFrom)) s.learnFrom = null;
  s.wholeDay = s.wholeDay === true;
  return s;
}

export function normalizeNote(n: Note): Note {
  return {
    ...n,
    paper: PAPERS.includes(n.paper) ? n.paper : 'sticky',
    color: COLORS.includes(n.color) ? n.color : 'butter',
    look: normalizeLook(n.look),
    repeat: n.repeat ?? { kind: 'none' },
    workOnly: !!n.workOnly,
    snoozeCount: n.snoozeCount ?? 0,
    doneAt: n.doneAt ?? null,
    doneDays: Array.isArray(n.doneDays) ? n.doneDays : [],
    doneLog: Array.isArray(n.doneLog) ? n.doneLog.filter((m) => Number.isFinite(m)) : [],
    snoozeLog: Array.isArray(n.snoozeLog) ? n.snoozeLog.filter((m) => Number.isFinite(m)) : [],
    pin: n.pin && typeof n.pin.x === 'number' && typeof n.pin.y === 'number' ? n.pin : null,
    link: safeLink(n.link),
    items: normalizeItems(n.items),
    sticker: n.sticker === 'none' || (n.sticker && (STICKERS as readonly string[]).includes(n.sticker)) ? n.sticker : null,
  };
}

function normalizeLook(l: Partial<NoteLook> | undefined): NoteLook {
  if (!l || typeof l.tearSeed !== 'number') return randomLook();
  const base = l as NoteLook;
  if (HOLDS.includes(base.hold) && typeof base.pinColor === 'string') return base;
  return { ...base, ...legacyHold(base.tearSeed) };
}
