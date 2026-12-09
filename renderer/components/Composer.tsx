'use client';

import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, useNow } from '@/lib/api';
import { Paper } from '@/components/Paper';
import { Clip, Pin } from '@/components/Pin';
import { PaperPicker } from '@/components/PaperPicker';
import { WhenPicker } from '@/components/When';
import { randomLook } from '@shared/look';
import { parseInput, pickColor } from '@shared/parse';
import { COLORS, HOLDS, PIN_COLORS, type Note, type NoteColor, type Paper as PaperKind, type Repeat, type Settings } from '@shared/types';
import { EMPTY_WHEN, describe, dueFrom, isPast, whenFromDate, type When } from '@shared/when';

/** What to open the composer with: nothing (a new note), a note to edit, or a repeat preset (new habit). */
export interface ComposerInit {
  note?: Note;
  repeat?: Repeat;
  workOnly?: boolean;
  /** opened from the + button: the note grows out of it and goes back into it */
  fromButton?: boolean;
}

interface Ctx {
  open: (init?: ComposerInit) => void;
  isOpen: boolean;
  /** bumps each time a note is stuck, so the button can react */
  stuck: number;
}
const ComposerCtx = createContext<Ctx>({ open: () => {}, isOpen: false, stuck: 0 });
export const useComposer = () => useContext(ComposerCtx);

const IDEAS = ['send the weekly report', 'reply to the client thread', 'book a room for the sync', 'update the project tracker', 'submit expense claims', 'follow up with the team'];
const spring = { type: 'spring', stiffness: 380, damping: 32 } as const;

export function ComposerHost({ settings, notes, children }: { settings: Settings | null; notes: Note[]; children: ReactNode }) {
  const [init, setInit] = useState<ComposerInit | null>(null);
  const [stuck, setStuck] = useState(0);
  const open = useCallback((i: ComposerInit = { fromButton: true }) => setInit(i), []);

  // N opens a new note from anywhere on the wall (not while typing somewhere)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target;
      const typing = t instanceof Element && !!t.closest('input, textarea, [contenteditable]');
      if (init || e.metaKey || e.ctrlKey || e.altKey || typing) return;
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        open({ fromButton: true });
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [init, open]);

  return (
    <ComposerCtx.Provider value={{ open, isOpen: !!init, stuck }}>
      {children}
      <AnimatePresence>
        {init && settings && (
          <Composer
            key="composer"
            init={init}
            settings={settings}
            recent={notes.map((n) => n.color)}
            onClose={(didStick) => {
              setInit(null);
              if (didStick) setStuck((n) => n + 1);
            }}
          />
        )}
      </AnimatePresence>
    </ComposerCtx.Provider>
  );
}

/** Handwriting gets smaller as the note fills up, like on paper. */
function handSize(len: number) {
  if (len <= 18) return 54;
  if (len <= 40) return 44;
  if (len <= 80) return 36;
  if (len <= 140) return 30;
  return 26;
}

function Composer({ init, settings, recent, onClose }: { init: ComposerInit; settings: Settings; recent: NoteColor[]; onClose: (stuck: boolean) => void }) {
  const editing = init.note;
  const now = useNow(15_000);
  // while it animates away, clicks go straight through to the wall
  const present = useIsPresent();
  const ta = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(editing?.text ?? '');
  const [paper, setPaper] = useState<PaperKind>(editing?.paper ?? settings.defaultPaper);
  const [chosenColor, setChosenColor] = useState<NoteColor | null>(editing?.color ?? null);
  const [look, setLook] = useState(() => editing?.look ?? randomLook());
  const [when, setWhen] = useState<When>(() =>
    editing
      ? whenFromDate(editing.dueAt ? new Date(editing.dueAt) : null, editing.repeat, editing.workOnly)
      : init.repeat
        ? { ...EMPTY_WHEN, repeat: init.repeat, workOnly: init.workOnly ?? true, minutes: init.repeat.kind === 'interval' ? null : 9 * 60 }
        : EMPTY_WHEN,
  );
  // once the picker is used it decides the time; until then, times typed in the note count
  const [touched, setTouched] = useState(!!editing || !!init.repeat);

  // an edited note keeps its words exactly; a new one has its time phrases read out
  const parsed = useMemo(() => (!editing && text.trim() ? parseInput(text) : null), [text, editing]);
  const color = chosenColor ?? pickColor(text, recent);
  const repeat: Repeat = touched ? when.repeat : (parsed?.repeat ?? { kind: 'none' });
  const past = touched && isPast(when, now);
  const title = editing ? text.trim() : parsed?.title || text.trim();
  const summary = touched ? describe(when, now) : parsed && (parsed.dueAt || parsed.repeat.kind !== 'none') ? parsed.summary : null;

  useEffect(() => {
    const t = setTimeout(() => {
      ta.current?.focus();
      const n = ta.current?.value.length ?? 0;
      ta.current?.setSelectionRange(n, n);
    }, 260);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose(false);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  const stick = async () => {
    if (!title || past) return;
    const due = touched ? dueFrom(when, new Date()) : (parsed?.dueAt ?? null);
    const dueAt = due?.toISOString() ?? null;
    if (editing) {
      const later = !!due && due > new Date();
      await api.updateNote(editing.id, {
        text: title,
        dueAt,
        repeat,
        paper,
        color,
        look,
        workOnly: repeat.kind === 'interval' ? when.workOnly : editing.workOnly,
        // moved to a later time: it leaves the desk and waits again
        state: editing.state === 'due' && later ? 'waiting' : editing.state,
      });
    } else {
      await api.createNote({ text: title, dueAt, repeat, paper, color, look, ...(touched && repeat.kind === 'interval' ? { workOnly: when.workOnly } : {}) });
    }
    onClose(true);
  };

  const fromButton = !!init.fromButton && !editing;
  const size = handSize(text.length);

  return (
    <div className="composer" style={{ pointerEvents: present ? undefined : 'none' }} role="dialog" aria-modal="true" aria-label={editing ? 'edit note' : 'new note'}>
      <motion.div className="c-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.28, ease: [0.4, 0, 0.2, 1] } }} transition={{ duration: 0.38, ease: [0.2, 0.8, 0.2, 1] }} onClick={() => onClose(false)}>
        <div className="c-grain" />
      </motion.div>

      <motion.button className="c-close" onClick={() => onClose(false)} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.2 } }} exit={{ opacity: 0, transition: { duration: 0.12 } }} aria-label="close">
        <svg viewBox="0 0 12 12"><path d="M3 3l6 6M9 3l-6 6" /></svg>
        <kbd>esc</kbd>
      </motion.button>

      <div className="c-stage">
        <motion.div className="c-left" exit={{ opacity: 0, transition: { duration: 0.16, ease: [0.4, 0, 1, 1] } }}>
          <motion.div
            className="c-note"
            layoutId={fromButton ? 'new-note' : undefined}
            initial={fromButton ? { opacity: 1 } : { opacity: 0, scale: 0.86, rotate: -5, y: 30 }}
            animate={{ opacity: 1, scale: 1, rotate: 0, y: 0 }}
            exit={fromButton ? { opacity: 0, transition: { duration: 0.15 } } : { opacity: 0, scale: 0.9, y: 20, transition: { duration: 0.2 } }}
            transition={{ type: 'spring', stiffness: 260, damping: 26 }}
          >
            <Paper paper={paper} color={color} look={look} className="big">
              <motion.div className="c-inner" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: fromButton ? 0.22 : 0.05, duration: 0.25 } }}>
                <div className="c-kicker">{editing ? 'editing this note' : 'a new note'}</div>
                <textarea
                  ref={ta}
                  className="hand"
                  style={{ fontSize: size }}
                  value={text}
                  placeholder="what should i remind you?"
                  spellCheck={false}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void stick();
                    }
                  }}
                />
                <div className={`c-when ${summary ? 'set' : ''} ${past ? 'past' : ''}`}>
                  <svg viewBox="0 0 30 14" aria-hidden>
                    <path d="M2 9c6-5 14-6 24-2m0 0l-4-4m4 4l-5 2" />
                  </svg>
                  <span className="hand">{past ? 'that time has gone by, pick a later one' : (summary ?? "no time yet, it'll wait on your wall")}</span>
                </div>
              </motion.div>
            </Paper>
          </motion.div>

          <AnimatePresence propagate>
            {!editing && !text && (
              <motion.div className="c-ideas" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.3 } }} exit={{ opacity: 0, transition: { duration: 0.12 } }}>
                <span>need a start?</span>
                {IDEAS.slice(0, 4).map((i) => (
                  <button key={i} className="chip" onClick={() => { setText(i); ta.current?.focus(); }}>
                    {i}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        <motion.aside className="c-panel" initial={{ opacity: 0, x: 48 }} animate={{ opacity: 1, x: 0, transition: { ...spring, delay: 0.06 } }} exit={{ opacity: 0, x: 20, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } }}>
          <WhenPicker
            bare
            value={when}
            now={now}
            onChange={(w) => {
              setWhen(w);
              setTouched(true);
            }}
          />
          <section className="when-sec c-paper">
            <div className="lbl">paper</div>
            <div className="c-paper-row">
              <PaperPicker size="md" value={paper} onChange={setPaper} stickyColor={color} />
              <AnimatePresence initial={false}>
                {paper === 'sticky' && (
                  <motion.div className="colors" role="radiogroup" aria-label="sticky color" initial={{ width: 0, opacity: 0 }} animate={{ width: 'auto', opacity: 1 }} exit={{ width: 0, opacity: 0 }} transition={spring}>
                    {COLORS.map((c) => (
                      <button key={c} role="radio" aria-checked={color === c} aria-label={c} className={color === c ? 'on' : ''} style={{ background: `var(--${c})` }} onClick={() => setChosenColor(c)} />
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </section>
          <section className="when-sec c-hold">
            <div className="lbl">held by</div>
            <div className="hold-row" role="radiogroup" aria-label="held by">
              {HOLDS.map((h) => (
                <button key={h} role="radio" aria-checked={look.hold === h} className={`hold-opt ${look.hold === h ? 'on' : ''}`} onClick={() => setLook({ ...look, hold: h })}>
                  <span className="hold-ico">
                    {h === 'tape' ? <i className="tape-ico" /> : h === 'pin' ? <Pin color={look.pinColor} x={50} size={20} /> : <Clip x={50} />}
                  </span>
                  {h}
                </button>
              ))}
              <AnimatePresence initial={false}>
                {look.hold === 'pin' && (
                  <motion.div className="colors" role="radiogroup" aria-label="pin color" initial={{ width: 0, opacity: 0 }} animate={{ width: 'auto', opacity: 1 }} exit={{ width: 0, opacity: 0 }} transition={spring}>
                    {PIN_COLORS.map((c) => (
                      <button key={c} role="radio" aria-checked={look.pinColor === c} aria-label="pin color" className={look.pinColor === c ? 'on' : ''} style={{ background: c }} onClick={() => setLook({ ...look, pinColor: c })} />
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </section>
          <footer className="c-foot">
            <span className="c-keys">
              <kbd>↵</kbd> {editing ? 'save' : 'stick'} · <kbd>⇧↵</kbd> new line
            </span>
            {touched && !editing && (
              <button
                className="btn ghost"
                onClick={() => {
                  setWhen(EMPTY_WHEN);
                  setTouched(false);
                }}
              >
                clear time
              </button>
            )}
            <button className="go big" disabled={!title || past} onClick={() => void stick()}>
              {editing ? 'Save' : 'Stick it'}
            </button>
          </footer>
        </motion.aside>
      </div>
    </div>
  );
}

/** The wall's "new note" button: a little sticky peeks out of it and grows into the composer. */
export function NewNoteButton({ color, paper }: { color: NoteColor; paper: PaperKind }) {
  const { open, isOpen, stuck } = useComposer();
  return (
    <div className="nb-wrap">
      <AnimatePresence>
        {stuck > 0 && (
          <motion.span key={stuck} className="nb-toast hand" initial={{ opacity: 0, y: 6, rotate: -4 }} animate={{ opacity: [0, 1, 1, 0], y: [6, 0, 0, -6] }} transition={{ duration: 2, times: [0, 0.12, 0.8, 1] }}>
            stuck ✓
          </motion.span>
        )}
      </AnimatePresence>
      <motion.button className="nb" onClick={() => open({ fromButton: true })} whileHover={{ y: -2 }} whileTap={{ scale: 0.96 }} animate={stuck ? { rotate: [0, -3, 2, 0] } : undefined} transition={{ duration: 0.4 }}>
        <span className="nb-slot">
          {!isOpen && <motion.span layoutId="new-note" className={`nb-note sw-${paper}`} style={paper === 'sticky' ? { background: `var(--${color})` } : undefined} transition={{ duration: 0.42, ease: [0.32, 0.72, 0, 1] }} />}
          <svg viewBox="0 0 12 12" className="nb-plus"><path d="M6 2.5v7M2.5 6h7" /></svg>
        </span>
        <span>new note</span>
        <kbd>N</kbd>
      </motion.button>
    </div>
  );
}
