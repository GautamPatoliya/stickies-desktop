'use client';

import { AnimatePresence, animate, motion, useIsPresent, useMotionValue } from 'motion/react';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, useNow } from '@/lib/api';
import { Paper } from '@/components/Paper';
import { Clip, Pin } from '@/components/Pin';
import { Sticker } from '@/components/Stickers';
import { stickerFor, STICKERS, type StickerChoice } from '@shared/stickers';
import { PaperPicker } from '@/components/PaperPicker';
import { WhenPicker } from '@/components/When';
import { randomLook } from '@shared/look';
import { parseInput, pickColor } from '@shared/parse';
import { joinNote, linkLabel, splitNote } from '@shared/extras';
import { firstLine, handSize, type HandSize } from '@shared/lines';
import { forceKey, inList, onNoteEnter } from '@/lib/note-keys';
import { ScrollArea } from '@/components/ScrollArea';
import type { TapeMark } from '@/components/TimeTape';
import { LinkChip } from '@/components/NoteExtras';
import { COLORS, HOLDS, PIN_COLORS, type Note, type NoteColor, type Paper as PaperKind, type Repeat, type Settings } from '@shared/types';
import { EMPTY_WHEN, describe, dueFrom, isPast, midnight, whenFromDate, type When } from '@shared/when';

/** What to open the composer with: nothing (a new note), a note to edit, or a repeat preset (new habit). */
export interface ComposerInit {
  note?: Note;
  repeat?: Repeat;
  workOnly?: boolean;
  /** a time picked on the day strip, for today */
  minutes?: number;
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

const PICKABLE = STICKERS.filter((s) => s !== 'wish');
/** Starters people actually set at work, by time of day. Each one shows off a time or a repeat. */
function ideasFor(now: Date): string[] {
  const h = now.getHours();
  if (h < 12) return ['standup at 10:30 every weekday', 'clear the inbox at 11', 'drink water every 2 hours', 'check PR reviews after lunch'];
  if (h < 16) return ['follow up with design at 3pm', 'stretch at 4pm', 'take a screen break every hour', 'submit timesheet friday 5pm'];
  return ["share today's update at 6pm", "write tomorrow's top 3 at 6:30pm", '1:1 prep tomorrow 10am', 'drink water every 2 hours'];
}
const spring = { type: 'spring', stiffness: 380, damping: 32 } as const;

export function ComposerHost({ settings, notes, children }: { settings: Settings | null; notes: Note[]; children: ReactNode }) {
  const [init, setInit] = useState<ComposerInit | null>(null);
  const [openings, setOpenings] = useState(0);
  const [stuck, setStuck] = useState(0);
  const open = useCallback((i: ComposerInit = { fromButton: true }) => {
    setOpenings((n) => n + 1);
    setInit(i);
  }, []);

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
            key={openings}
            init={init}
            settings={settings}
            notes={notes}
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
const INK_SIZE: Record<HandSize, number> = { xl: 54, l: 44, m: 36, s: 30, xs: 26 };

function Composer({ init, settings, notes, onClose }: { init: ComposerInit; settings: Settings; notes: Note[]; onClose: (stuck: boolean) => void }) {
  const editing = init.note;
  const now = useNow(15_000);
  // while it animates away, clicks go straight through to the wall
  const present = useIsPresent();
  const ta = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(editing ? joinNote(editing) : '');
  const [paper, setPaper] = useState<PaperKind>(editing?.paper ?? settings.defaultPaper);
  const [chosenColor, setChosenColor] = useState<NoteColor | null>(editing?.color ?? null);
  const [look, setLook] = useState(() => editing?.look ?? randomLook());
  // undefined: chosen from the words as you write
  const [stickerChoice, setStickerChoice] = useState<StickerChoice | undefined>(editing?.sticker ?? undefined);
  const [when, setWhen] = useState<When>(() =>
    editing
      ? whenFromDate(editing.dueAt ? new Date(editing.dueAt) : null, editing.repeat, editing.workOnly)
      : init.repeat
        ? { ...EMPTY_WHEN, repeat: init.repeat, workOnly: init.workOnly ?? false, minutes: init.repeat.kind === 'interval' ? null : 9 * 60 }
        : init.minutes !== undefined
          ? { ...EMPTY_WHEN, day: midnight(now), minutes: init.minutes }
          : EMPTY_WHEN,
  );
  // once the picker is used it decides the time; until then, times typed in the note count
  // caret on a list line: Enter writes the next one instead of sticking the note
  const [listing, setListing] = useState(false);
  const [touched, setTouched] = useState(!!editing || !!init.repeat || init.minutes !== undefined);

  // an edited note keeps its words exactly; a new one has its time phrases read out
  // a link and "- steps" are split out first; times are read from the words that are left
  const split = useMemo(() => splitNote(text), [text]);
  const parsed = useMemo(() => (!editing && split.body ? parseInput(split.body) : null), [split.body, editing]);
  const recent = useMemo(() => notes.map((n) => n.color), [notes]);
  const color = chosenColor ?? pickColor(text, recent);
  const repeat: Repeat = touched ? when.repeat : (parsed?.repeat ?? { kind: 'none' });
  const past = touched && isPast(when, now);
  const title = (editing ? split.body : parsed?.title || split.body) || (split.link ? linkLabel(split.link) : '') || (split.items.length ? 'checklist' : '');
  const summary = touched ? describe(when, now) : parsed && (parsed.dueAt || parsed.repeat.kind !== 'none') ? parsed.summary : null;

  // what's already on the day being picked, so the tape can show it
  const onDay = (when.day ?? now).toDateString();
  const marks = useMemo<TapeMark[]>(
    () =>
      notes
        .filter((n) => n.state !== 'done' && n.dueAt && n.id !== editing?.id && new Date(n.dueAt).toDateString() === onDay)
        .map((n) => {
          const d = new Date(n.dueAt!);
          return { minutes: d.getHours() * 60 + d.getMinutes(), color: n.color, text: firstLine(n.text) };
        }),
    [notes, onDay, editing?.id],
  );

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
        sticker: stickerChoice ?? null,
        link: split.link,
        items: split.items,
        workOnly: repeat.kind === 'interval' ? when.workOnly : editing.workOnly,
        // moved to a later time: it leaves the desk and waits again
        state: editing.state === 'due' && later ? 'waiting' : editing.state,
      });
    } else {
      await api.createNote({ text: title, dueAt, repeat, paper, color, look, link: split.link, items: split.items, ...(stickerChoice ? { sticker: stickerChoice } : {}), ...(touched && repeat.kind === 'interval' ? { workOnly: when.workOnly } : {}) });
    }
    onClose(true);
  };

  const fromButton = !!init.fromButton && !editing;
  const autoSticker = stickerFor(title);
  const shownSticker = stickerChoice === 'none' ? null : (stickerChoice ?? autoSticker);
  // The note flies out of the + button and back into it. Measured, not a shared-layout morph,
  // so it always ends fully on screen however fast you open and close.
  const noteRef = useRef<HTMLDivElement>(null);
  const nx = useMotionValue(0);
  const ny = useMotionValue(0);
  const ns = useMotionValue(1);
  const nr = useMotionValue(0);
  const [home, setHome] = useState<{ x: number; y: number; s: number } | null>(null);
  useLayoutEffect(() => {
    const el = noteRef.current;
    const from = fromButton ? document.querySelector('.nb-slot')?.getBoundingClientRect() : null;
    if (!el) return;
    if (!from) {
      ns.set(0.88); nr.set(-4); ny.set(24);
      void animate(ns, 1, { type: 'spring', stiffness: 300, damping: 26 });
      void animate(nr, 0, { type: 'spring', stiffness: 300, damping: 26 });
      void animate(ny, 0, { type: 'spring', stiffness: 300, damping: 26 });
      return;
    }
    const to = el.getBoundingClientRect();
    const h = { x: from.left + from.width / 2 - (to.left + to.width / 2), y: from.top + from.height / 2 - (to.top + to.height / 2), s: from.width / to.width };
    setHome(h);
    nx.set(h.x); ny.set(h.y); ns.set(h.s); nr.set(-8);
    const t = { type: 'spring', stiffness: 210, damping: 25, mass: 0.9 } as const;
    void animate(nx, 0, t);
    void animate(ny, 0, t);
    void animate(ns, 1, t);
    void animate(nr, 0, { ...t, damping: 18 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const size = INK_SIZE[handSize(text)];

  return (
    <div className="composer" style={{ pointerEvents: present ? undefined : 'none' }} role="dialog" aria-modal="true" aria-label={editing ? 'edit note' : 'new note'}>
      <motion.div className="c-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.28, ease: [0.4, 0, 0.2, 1] } }} transition={{ duration: 0.38, ease: [0.2, 0.8, 0.2, 1] }} onClick={() => onClose(false)}>
        <div className="c-grain" />
      </motion.div>

      <motion.button className="c-close" onClick={() => onClose(false)} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.2 } }} exit={{ opacity: 0, transition: { duration: 0.12 } }} aria-label="close">
        <svg viewBox="0 0 12 12"><path d="M3 3l6 6M9 3l-6 6" /></svg>
        <kbd>esc</kbd>
      </motion.button>

      <ScrollArea className="c-scroll">
      <div className="c-stage" onClick={(e) => e.target === e.currentTarget && onClose(false)}>
        <div className="c-left">
          <motion.div
            ref={noteRef}
            className="c-note"
            style={{ x: nx, y: ny, scale: ns, rotate: nr }}
            exit={
              home
                ? { x: home.x, y: home.y, scale: home.s, rotate: -8, opacity: 0, transition: { duration: 0.34, ease: [0.4, 0, 0.2, 1], opacity: { duration: 0.34, ease: [0.7, 0, 1, 1] } } }
                : { scale: 0.92, y: 16, opacity: 0, transition: { duration: 0.2 } }
            }
          >
            <Paper paper={paper} color={color} look={look} className="big" sticker={shownSticker} stickerSize={96}>
              <motion.div className="c-inner" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: fromButton ? 0.22 : 0.05, duration: 0.25 } }}>
                <div className="c-kicker">{editing ? 'editing this note' : 'a new note'}</div>
                <ScrollArea className="c-write" cap>
                  <textarea
                    ref={ta}
                    className="hand"
                    style={{ fontSize: size }}
                    value={text}
                    placeholder="what should i remind you?"
                    spellCheck={false}
                    onChange={(e) => setText(e.target.value)}
                    onSelect={(e) => setListing(inList(e.currentTarget))}
                    onKeyDown={(e) => onNoteEnter(e, () => void stick())}
                  />
                </ScrollArea>
                {(split.link || split.items.length > 0) && (
                  <div className="c-extras">
                    {split.link && <LinkChip url={split.link} still />}
                    {split.items.length > 0 && <span className="c-steps hand">{split.items.length === 1 ? '1 step' : `${split.items.length} steps`} to tick off</span>}
                  </div>
                )}
                <div className={`c-when ${summary ? 'set' : ''} ${past ? 'past' : ''}`}>
                  <svg viewBox="0 0 30 14" aria-hidden>
                    <path d="M2 9c6-5 14-6 24-2m0 0l-4-4m4 4l-5 2" />
                  </svg>
                  <span className="hand">{past ? 'that time has gone by, pick a later one' : (summary ?? "no time yet, it'll wait on your wall")}</span>
                </div>
              </motion.div>
            </Paper>
          </motion.div>

          {!editing && (
            <motion.div
              className="c-ideas"
              aria-hidden={!!text}
              style={{ pointerEvents: text ? 'none' : undefined }}
              initial={{ opacity: 0, y: 6 }}
              animate={text ? { opacity: 0, y: 4, transition: { duration: 0.12 } } : { opacity: 1, y: 0, transition: { delay: 0.3, duration: 0.25 } }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
            >
              <span>need a start?</span>
              {ideasFor(new Date()).map((i) => (
                <button key={i} className="chip" tabIndex={text ? -1 : 0} onClick={() => { setText(i); ta.current?.focus(); }}>
                  {i}
                </button>
              ))}
            </motion.div>
          )}
        </div>

        <motion.aside className="c-panel" initial={{ opacity: 0, x: 48 }} animate={{ opacity: 1, x: 0, transition: { ...spring, delay: 0.06 } }} exit={{ opacity: 0, x: 20, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } }}>
          <WhenPicker
            bare
            hours={settings}
            marks={marks}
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
          <section className="when-sec c-finish">
            <div className="lbl">held by, and a sticker</div>
            <div className="hold-row" role="radiogroup" aria-label="held by">
              {HOLDS.map((h) => (
                <button key={h} role="radio" aria-checked={look.hold === h} className={`hold-opt ${look.hold === h ? 'on' : ''}`} onClick={() => setLook({ ...look, hold: h })}>
                  <span className="hold-ico">
                    {h === 'tape' ? <i className="tape-ico" /> : h === 'pin' ? <Pin color={look.pinColor} x={50} size={20} /> : <Clip x={50} />}
                  </span>
                  <span className="hold-name">{h}</span>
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
            <div className="stk-row" role="radiogroup" aria-label="sticker">
              <button role="radio" aria-checked={stickerChoice === undefined} className={`stk-opt auto ${stickerChoice === undefined ? 'on' : ''}`} onClick={() => setStickerChoice(undefined)} title="picked from what you write">
                {autoSticker ? <Sticker name={autoSticker} size={27} /> : <span className="stk-auto-dot" />}
                <span>auto</span>
              </button>
              {PICKABLE.map((n) => (
                <button key={n} role="radio" aria-checked={stickerChoice === n} aria-label={n} title={n} className={`stk-opt ${stickerChoice === n ? 'on' : ''}`} onClick={() => setStickerChoice(n)}>
                  <Sticker name={n} size={27} />
                </button>
              ))}
              <button role="radio" aria-checked={stickerChoice === 'none'} aria-label="no sticker" className={`stk-opt none ${stickerChoice === 'none' ? 'on' : ''}`} onClick={() => setStickerChoice('none')} title="no sticker">
                <svg viewBox="0 0 20 20" aria-hidden><circle cx="10" cy="10" r="7" /><path d="M5 15L15 5" /></svg>
              </button>
            </div>
          </section>
          <footer className="c-foot">
            <span className="c-keys">
              {listing ? (
                <>
                  <kbd>↵</kbd> next line · <kbd>{forceKey()}</kbd> {editing ? 'save' : 'stick'}
                </>
              ) : (
                <>
                  <kbd>↵</kbd> {editing ? 'save' : 'stick'} · <kbd>⇧↵</kbd> new line
                </>
              )}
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
      </ScrollArea>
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
          <motion.span className={`nb-note sw-${paper}`} style={paper === 'sticky' ? { background: `var(--${color})` } : undefined} animate={{ opacity: isOpen ? 0 : 1, scale: isOpen ? 0.6 : 1 }} transition={isOpen ? { duration: 0.08 } : { delay: 0.3, type: 'spring', stiffness: 420, damping: 18 }} />
          <svg viewBox="0 0 12 12" className="nb-plus"><path d="M6 2.5v7M2.5 6h7" /></svg>
        </span>
        <span>new note</span>
        <kbd>N</kbd>
      </motion.button>
    </div>
  );
}
