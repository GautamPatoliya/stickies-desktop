'use client';

import { motion, useReducedMotion } from 'motion/react';
import { countOn } from '@shared/habits';
import { goalToday, sinceLast } from '@shared/sense';
import { undoLast } from '@shared/notes';
import { dayKey } from '@shared/recur';
import { stickerOf } from '@shared/stickers';
import type { Note, Settings } from '@shared/types';
import { api } from '@/lib/api';

/** Past this many a day, separate marks turn into noise; a line reads better. */
const MOST = 10;

/** One glass or one pen mark: filled once it's done. */
export function Mark({ kind, full, size = 26 }: { kind: 'glass' | 'tick'; full: boolean; size?: number }) {
  const still = useReducedMotion();
  const t = still ? { duration: 0 } : ({ type: 'spring', stiffness: 260, damping: 18 } as const);
  if (kind === 'glass') {
    return (
      <svg viewBox="0 0 26 30" width={size} height={(size * 30) / 26} className={`mk ${full ? 'full' : ''}`} aria-hidden>
        <motion.path className="mk-water" d="M5.6 11.5c2.4-1.5 4.8 1.2 7.3.1 2.6-1.1 4.9-.9 7.5-.1l-1.4 14c-.1.9-.7 1.4-1.6 1.4H8.6c-.9 0-1.5-.5-1.6-1.4z" initial={false} animate={{ scaleY: full ? 1 : 0 }} style={{ originY: 1 }} transition={t} />
        <path className="mk-line" d="M4.2 3.6c5.9-.5 11.8-.4 17.7.1l-2.2 21.7c-.2 1.5-1 2.2-2.5 2.2H8.9c-1.5 0-2.3-.8-2.5-2.2z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 26 26" width={size} height={size} className={`mk ${full ? 'full' : ''}`} aria-hidden>
      <path className="mk-line" d="M13 2.8c5.9-.1 10.3 4.3 10.2 10.1-.1 5.9-4.5 10.3-10.3 10.2C7 23 2.7 18.7 2.8 12.9 2.9 7.2 7.2 2.9 13 2.8z" />
      <motion.path className="mk-tick" d="M8 13.4l3.5 3.5 6.5-7.7" initial={false} animate={{ pathLength: full ? 1 : 0, opacity: full ? 1 : 0 }} transition={t} />
    </svg>
  );
}

export const markKind = (note: Note) => (stickerOf(note) === 'water' ? 'glass' : 'tick');

/**
 * Today, for a habit that comes round many times: one mark per time.
 * Press an empty one when you've had a glass without being asked; press the last full one to take it back.
 */
export function Tally({ note, now, settings, size }: { note: Note; now: Date; settings: Settings; size?: number }) {
  const count = countOn(note, dayKey(now));
  const goal = goalToday(note, now, settings);
  const covered = count >= goal;
  // the next one darkens as its time comes round
  const gap = note.repeat.kind === 'interval' ? note.repeat.minutes : 60;
  const near = Math.min(1, (sinceLast(note, now) ?? gap) / gap);
  const kind = markKind(note);
  const add = () => void api.done(note.id);
  const undo = () => {
    const { doneLog, doneDays } = undoLast(note);
    void api.updateNote(note.id, { doneLog, doneDays });
  };
  const words = (covered && count > 0) || goal > MOST ? `${count} today` : `${count} of ${goal} today`;
  return (
    <div className="tally" onDoubleClick={(e) => e.stopPropagation()}>
      {goal <= MOST ? (
        <div className="marks" role="group" aria-label={words}>
          {Array.from({ length: goal }, (_, i) => (
            <button key={i} style={i === count ? { opacity: 0.55 + near * 0.45 } : i > count ? { opacity: 0.55 } : undefined} onClick={i < count ? undo : add} title={i < count ? 'take one back' : 'had one? tick it'} aria-label={i < count ? 'take one back' : 'add one'}>
              <Mark kind={kind} full={i < count} size={size} />
            </button>
          ))}
          {covered && (
            <button className="one-more" onClick={add} title="one more? add it" aria-label="add one more">
              <Mark kind={kind} full={false} size={size} />
            </button>
          )}
        </div>
      ) : (
        <div className="tally-line">
          <svg viewBox="0 0 160 10" preserveAspectRatio="none" aria-hidden>
            <path className="rest" d="M2 6c30-4 52 3 78 0s50-3 78-1" pathLength={1} />
            <path className="ink" d="M2 6c30-4 52 3 78 0s50-3 78-1" pathLength={1} style={{ strokeDasharray: `${Math.min(1, count / goal)} 1` }} />
          </svg>
          <button onClick={add} title="did one? tick it" aria-label="add one">
            <Mark kind={kind} full={false} size={22} />
          </button>
        </div>
      )}
      <span className="tally-n">{words}</span>
    </div>
  );
}
