import type { StickerChoice } from './stickers';
import type { CheckItem } from './extras';
export type Paper = 'sticky' | 'notebook' | 'grid' | 'kraft' | 'card';
export type NoteColor = 'butter' | 'peach' | 'mint' | 'lilac' | 'sky' | 'pink';

export const PAPERS: Paper[] = ['sticky', 'notebook', 'grid', 'kraft', 'card'];
export const COLORS: NoteColor[] = ['butter', 'peach', 'mint', 'lilac', 'sky', 'pink'];

export type Repeat =
  | { kind: 'none' }
  | { kind: 'interval'; minutes: number }
  | { kind: 'daily' }
  | { kind: 'workdays' }
  | { kind: 'weekly'; days: number[] };

/** Generated once at creation and kept forever, so a note always looks the same. */
/** What holds a note up. Saved on the note, so it never changes on its own. */
export type Hold = 'tape' | 'pin' | 'clip';
export const HOLDS: Hold[] = ['tape', 'pin', 'clip'];
export const PIN_COLORS = ['#d2553f', '#33302b', '#c99a35', '#4f8090', '#7d6bb0'];

export interface NoteLook {
  tilt: number;
  tapeX: number;
  tapeW: number;
  tapeAngle: number;
  tearSeed: number;
  hold: Hold;
  /** head color when hold is 'pin' */
  pinColor: string;
}

/** waiting = scheduled, due = on the desktop now, done = crumpled. */
export type NoteState = 'waiting' | 'due' | 'done';

export interface Note {
  id: string;
  text: string;
  dueAt: string | null;
  repeat: Repeat;
  /** Interval repeats only fire inside working days and hours. */
  workOnly: boolean;
  paper: Paper;
  color: NoteColor;
  look: NoteLook;
  state: NoteState;
  snoozeCount: number;
  createdAt: string;
  doneAt: string | null;
  /** Days (YYYY-MM-DD) this repeating note was completed, newest last, capped. */
  doneDays: string[];
  /** Each time this repeating note was done, in minutes since 1970, oldest first, capped. */
  doneLog: number[];
  /** Each time this repeating note was put off, same form, so it can learn when not to come. */
  snoozeLog?: number[];
  /** The sticker you picked; missing means one is chosen from the note's words. */
  sticker?: StickerChoice | null;
  /** Dragged somewhere on the desktop: stays there (px from the overlay's top-left) until done. */
  pin: { x: number; y: number } | null;
  /** a web link the note is about; opens from the note */
  link?: string | null;
  /** a small checklist; ticking the last one finishes the note */
  items?: CheckItem[];
}

export interface Settings {
  version: 1;
  name: string;
  /** 0 = Sunday … 6 = Saturday (same as Daybook). */
  workingDays: number[];
  workStartMin: number;
  workEndMin: number;
  quietStartMin: number;
  quietEndMin: number;
  launchAtLogin: boolean;
  sound: boolean;
  /** soft doodles pressed into the wall's empty spots */
  doodles: boolean;
  arrive: 'top-right' | 'top-left';
  defaultPaper: Paper;
  onboarded: boolean;
  /** ISO time; while in the future no note pops up (presenting / focus). */
  pausedUntil: string | null;
  profileSource: 'daybook' | 'manual';
  /** habits fit themselves to this person, from what they tick off and put off */
  learn: boolean;
  /** forget everything before this (minutes since 1970); null = use it all */
  learnFrom: number | null;
  /** habits were moved from work hours to the whole day (done once, see toWholeDay) */
  wholeDay: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  name: '',
  workingDays: [1, 2, 3, 4, 5],
  workStartMin: 10 * 60,
  workEndMin: 19 * 60,
  quietStartMin: 22 * 60,
  quietEndMin: 8 * 60,
  launchAtLogin: true,
  sound: false,
  doodles: true,
  arrive: 'top-right',
  defaultPaper: 'sticky',
  onboarded: false,
  pausedUntil: null,
  profileSource: 'manual',
  learn: true,
  learnFrom: null,
  wholeDay: false,
};

export interface NoteDraft {
  text: string;
  dueAt: string | null;
  repeat: Repeat;
  workOnly?: boolean;
  paper?: Paper;
  color?: NoteColor;
  /** keep the look the composer previewed, so the note on the wall is the one you wrote on */
  look?: NoteLook;
  sticker?: StickerChoice | null;
  link?: string | null;
  items?: CheckItem[];
}

export interface DaybookProfile {
  name: string;
  workingDays: number[];
  workStartMin: number;
  workEndMin: number;
}

/**
 * Where the updater is. `off` = a dev/test build that never checks.
 * Mac builds are unsigned, so on a Mac a newer version is `available` (download + replace), never `ready`.
 * On Windows `available` means the download failed: the installer can be fetched by hand while it keeps trying.
 */
export type UpdatePhase = 'off' | 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error';

export interface UpdateState {
  phase: UpdatePhase;
  /** the version running now */
  current: string;
  /** the newer version, once one is known (kept through errors) */
  next?: string;
  /** download progress, 0–100 (Windows) */
  percent?: number;
  /** the new version's one-line summary and highlights, from its release notes */
  intro?: string;
  notes?: { lead?: string; text: string }[];
  /** a plain-words reason the last check failed */
  error?: string;
  /** a check is running (the phase stays put when a newer version is already known) */
  checking: boolean;
  /** when the last check that worked finished, ISO */
  checkedAt?: string;
  /** when it looks again by itself, ISO */
  nextCheckAt?: string;
  /** set on the first start after an update: the version it came from */
  updatedFrom?: string;
  /** nobody has seen this offer in the window yet, so it waits on the desktop as a note */
  desk: boolean;
  platform: string;
  /** Windows: restart applies the update. Mac (unsigned): download and replace by hand. */
  canInstallInPlace: boolean;
  /** "tomorrow" was pressed for this version: quiet until the next morning */
  later: boolean;
  /** Mac: where to get the new version, and the command that lets macOS open it */
  mac?: { dmgUrl: string; releasesUrl: string; command: string };
  /** Windows: the installer, if restarting fails */
  setupUrl?: string;
}
