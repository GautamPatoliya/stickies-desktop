'use client';

import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { api, fmtTime } from '@/lib/api';
import { handSize } from '@shared/lines';
import { dayKey } from '@shared/recur';
import { hunch } from '@shared/sense';
import type { Note, Settings } from '@shared/types';

const KEY = 'stickies.hunch';
type Said = Record<string, { day: string; no: number }>;
const read = (): Said => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Said;
  } catch {
    return {};
  }
};

/** A note in pencil: one you keep writing on days like this. Ink it, or rub it out. Rubbed out three times, it stops coming. */
export function HunchNote({ notes, now, settings }: { notes: Note[]; now: Date; settings: Settings }) {
  const [said, setSaid] = useState<Said>(read);
  const today = dayKey(now);
  const half = Math.floor(+now / 1_800_000);
  // one a day: an answer is an answer, not a cue for the next question
  const asked = Object.values(said).some((x) => x.day === today);
  const h = useMemo(() => (asked ? null : hunch(notes, now, settings, (k) => (said[k]?.no ?? 0) >= 3)), [notes, half, today, said, settings]); // eslint-disable-line react-hooks/exhaustive-deps
  const remember = (key: string, no: number) => {
    const next = { ...said, [key]: { day: today, no } };
    setSaid(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // storage off: it just asks again next time
    }
  };
  return (
    <AnimatePresence>
      {h && (
        <motion.div key={h.key} className="hunch" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.16 } }}>
          <small>{h.why}</small>
          <p className={`hand sz-${handSize(h.note.text)}`}>{h.note.text}</p>
          <div>
            <button
              className="btn p"
              onClick={() => {
                remember(h.key, 0);
                void api.createNote({ text: h.note.text, dueAt: h.at?.toISOString() ?? null, repeat: { kind: 'none' }, paper: h.note.paper, color: h.note.color, link: h.note.link, items: h.note.items?.map((i) => ({ ...i, done: false })) });
              }}
            >
              {h.at ? `stick it for ${fmtTime(h.at)}` : 'stick it'}
            </button>
            <button className="btn ghost" onClick={() => remember(h.key, (said[h.key]?.no ?? 0) + 1)}>
              not today
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
