'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { api, fmtTime, useNotes, useSettings } from '@/lib/api';
import { Paper } from '@/components/Paper';
import { snoozePresets } from '@shared/notes';
import { streak } from '@shared/recur';
import type { Note } from '@shared/types';

type Leave = 'done' | 'snooze';
const MAX_VISIBLE = 3;

/** The transparent layer over the desktop. Only the notes catch the mouse. */
export default function Overlay() {
  const notes = useNotes();
  const settings = useSettings();
  const [leaving, setLeaving] = useState<Record<string, Leave>>({});
  const over = useRef(false);

  useEffect(() => {
    document.documentElement.classList.add('clear');
  }, []);

  const paused = !!settings?.pausedUntil && new Date(settings.pausedUntil) > new Date();
  const due = paused
    ? []
    : notes.filter((n) => n.state === 'due').sort((a, b) => +new Date(a.dueAt ?? 0) - +new Date(b.dueAt ?? 0));
  const visible = due.slice(0, MAX_VISIBLE);
  const waited = due.filter((n) => n.dueAt && Date.now() - +new Date(n.dueAt) > 15 * 60_000).length;
  const side = settings?.arrive === 'top-left' ? 'left' : 'right';

  const hover = (v: boolean) => {
    if (over.current === v) return;
    over.current = v;
    void api.overlayHover(v);
  };

  const leave = (id: string, how: Leave, action: () => Promise<unknown>) => {
    setLeaving((l) => ({ ...l, [id]: how }));
    hover(false);
    void action();
  };

  return (
    <div className="overlay">
      <div className={`stack ${side}`} onMouseEnter={() => hover(true)} onMouseLeave={() => hover(false)}>
        {waited > 1 && (
          <motion.div className="waited" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
            {waited} notes waited for you
          </motion.div>
        )}
        <AnimatePresence
          onExitComplete={() => {
            if (!document.querySelector('.pop')) void api.overlayIdle();
          }}
        >
          {visible.map((n, i) => (
            <DeskNote key={n.id} note={n} index={i} side={side} leaving={leaving[n.id]} onLeave={leave} />
          ))}
        </AnimatePresence>
        {due.length > MAX_VISIBLE && <div className="more">+{due.length - MAX_VISIBLE} more on your wall</div>}
      </div>
    </div>
  );
}

function DeskNote({
  note,
  index,
  side,
  leaving,
  onLeave,
}: {
  note: Note;
  index: number;
  side: 'left' | 'right';
  leaving?: Leave;
  onLeave: (id: string, how: Leave, action: () => Promise<unknown>) => void;
}) {
  const [snoozing, setSnoozing] = useState(false);
  const away = side === 'right' ? 1 : -1;
  const due = note.dueAt ? new Date(note.dueAt) : new Date();
  const days = streak(note.doneDays, new Date());

  // done: scrunch into a ball, then toss up toward the tray; snooze: fold and slide off the edge
  const exit =
    leaving === 'snooze'
      ? { x: 340 * away, scaleY: 0.12, rotate: 8 * away, opacity: 0, transition: { duration: 0.5, ease: [0.5, 0, 0.75, 0] as const } }
      : {
          scale: [1, 0.55, 0.22, 0.18],
          rotate: [note.look.tilt, 40, 160, 260],
          borderRadius: ['4px', '40%', '50%', '50%'],
          x: [0, 0, 60 * away, 220 * away],
          y: [0, 0, -40, -260],
          opacity: [1, 1, 1, 0],
          transition: { duration: 0.85, times: [0, 0.35, 0.6, 1], ease: 'easeIn' as const },
        };

  return (
    <motion.div
      className="pop"
      layout
      initial={{ y: -180, x: 30 * away, rotate: -14 * away, opacity: 0 }}
      animate={{ y: 0, x: 0, rotate: note.look.tilt, opacity: 1 }}
      exit={exit}
      transition={{ type: 'spring', stiffness: 260, damping: 16, delay: index * 0.12 }}
      style={{ originY: 0 }}
    >
      {/* settle: one small swing on the tape after landing */}
      <motion.div
        initial={{ rotate: 0 }}
        animate={{ rotate: [0, 3.5 * away, -2 * away, 1 * away, 0] }}
        transition={{ duration: 1.1, delay: 0.35 + index * 0.12, ease: 'easeOut' }}
        style={{ originY: 0 }}
      >
        <Paper paper={note.paper} color={note.color} look={note.look} tilt={false}>
          <div className="k">
            <span className="live" /> NOW · {fmtTime(due).toUpperCase()}
          </div>
          <h3 className="hand">
            <motion.span
              className="write"
              initial={{ clipPath: 'inset(0 100% 0 0)' }}
              animate={{ clipPath: 'inset(0 0% 0 0)' }}
              transition={{ duration: 0.7, delay: 0.4 + index * 0.12, ease: 'easeOut' }}
            >
              {note.text}
            </motion.span>
          </h3>
          {note.repeat.kind !== 'none' && days > 1 && <p>{days} days in a row. nice.</p>}
          {note.snoozeCount > 1 && <p>snoozed {note.snoozeCount}×, no rush.</p>}

          <AnimatePresence mode="wait" initial={false}>
            {snoozing ? (
              <motion.div key="opts" className="opts" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                {snoozePresets().map((p) => (
                  <button key={p.label} onClick={() => onLeave(note.id, 'snooze', () => api.snoozeUntil(note.id, p.at))}>
                    {p.label}
                    <span>{fmtTime(p.at)}</span>
                  </button>
                ))}
              </motion.div>
            ) : (
              <motion.div key="row" className="row" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <button onClick={() => setSnoozing(true)}>snooze</button>
                <button className="p" onClick={() => onLeave(note.id, 'done', () => api.done(note.id))}>
                  done
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </Paper>
      </motion.div>
    </motion.div>
  );
}
