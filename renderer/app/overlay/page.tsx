'use client';

import { stickerOf } from '@shared/stickers';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AnimatePresence, motion, useMotionValue, useReducedMotion, type PanInfo } from 'motion/react';
import { api, fmtTime, useNotes, usePresence, useSettings } from '@/lib/api';
import { Paper } from '@/components/Paper';
import { snoozePresets } from '@shared/notes';
import { dayKey } from '@shared/recur';
import { countOn, isManyTimes } from '@shared/habits';
import { goalToday } from '@shared/sense';
import { handSize } from '@shared/lines';
import { ScrollArea } from '@/components/ScrollArea';
import { Stamp } from '@/components/Stamp';
import { UpdateDeskNote } from '@/components/Update';
import { useUpdates } from '@/lib/updates';
import { Checklist, LinkChip, toggleItem } from '@/components/NoteExtras';
import { play, preloadSounds, type PaperSound } from '@/lib/sound';
import { DEFAULT_SETTINGS, type Note, type Settings } from '@shared/types';

type Leave = 'done' | 'snooze' | 'stamp';
const MAX_VISIBLE = 3;
/** notes due this close together land as one pile, not one pop-up each */
const TOGETHER_MS = 5 * 60_000;
const NOTE_W = 280;

/** The transparent layer over the desktop. Only the notes catch the mouse. */
export default function Overlay() {
  const notes = useNotes();
  const settings = useSettings();
  const [leaving, setLeaving] = useState<Record<string, Leave>>({});
  // A note that comes due again is a new appearance. The exit flag from the last
  // time it left must not carry over, or Done and Snooze return immediately.
  const dueBefore = useRef<Set<string>>(new Set());
  const [active, setActive] = useState<string | null>(null);
  const over = useRef(false);
  const dragging = useRef(false);
  const hold = usePresence();
  const upd = useUpdates();
  // a new version isn't urgent: it waits for the first moment notes may land, with no tab at the edge
  const fresh = !!upd?.desk && !hold;
  // in quiet hours / Focus, notes wait in a tab at the edge; a click brings them out until you look away
  const [peek, setPeek] = useState(false);

  useEffect(() => {
    document.documentElement.classList.add('clear');
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('evening', hold === 'quiet');
    if (!hold) setPeek(false);
  }, [hold]);

  const due = notes.filter((n) => n.state === 'due').sort((a, b) => +new Date(a.dueAt ?? 0) - +new Date(b.dueAt ?? 0));
  // presenting: nothing on screen at all, not even the tab
  const tucked = hold === 'presenting' || (!!hold && !peek);
  // notes that came due together land as one pile: one interruption, the rest underneath
  const [spread, setSpread] = useState(false);
  const loose = due.filter((n) => !n.pin);
  const first = loose[0] ? +new Date(loose[0].dueAt ?? 0) : 0;
  const together = loose.filter((n) => Math.abs(+new Date(n.dueAt ?? 0) - first) <= TOGETHER_MS);
  const piled = !spread && together.length >= 2;
  const under = piled ? together.slice(1) : [];
  const shown = piled ? due.filter((n) => !under.includes(n)) : due;
  const visible = tucked ? [] : shown.slice(0, MAX_VISIBLE);
  // once a pile is gone, the next one piles up again
  useEffect(() => {
    if (loose.length === 0) setSpread(false);
  }, [loose.length]);
  // a note that was waiting underneath comes up from the pile, not from the top of the screen
  const wasUnder = useRef<Set<string>>(new Set());
  const fromPile = new Set(wasUnder.current);
  useEffect(() => {
    wasUnder.current = new Set(under.map((n) => n.id));
  });
  useEffect(() => {
    const nowDue = new Set(due.map((n) => n.id));
    const returned = [...nowDue].filter((id) => !dueBefore.current.has(id));
    dueBefore.current = nowDue;
    if (!returned.some((id) => leaving[id])) return;
    setLeaving((current) => {
      const next = { ...current };
      for (const id of returned) delete next[id];
      return next;
    });
  }, [notes, leaving]);
  const waited = due.filter((n) => n.dueAt && Date.now() - +new Date(n.dueAt) > 15 * 60_000).length;
  const side: 'left' | 'right' = settings?.arrive === 'top-left' ? 'left' : 'right';

  // `tuck`: leaving a note after a peek puts the notes back in their tab; leaving the tab itself must not
  const hover = (v: boolean, tuck = true) => {
    if (!v && dragging.current) return;
    if (over.current === v) return;
    over.current = v;
    if (!v) {
      setActive(null);
      if (tuck) setPeek(false);
    }
    void api.overlayHover(v);
  };
  const hoverRef = useRef(hover);
  hoverRef.current = hover;
  // A note can land under a pointer that is not moving. mouseenter does not fire then,
  // so the overlay keeps ignoring the mouse and the press goes to the window underneath.
  // Skip the poll while a note is exiting so the transparent window keeps compositing the animation.
  const exiting = Object.keys(leaving).length > 0;
  const watching = !exiting && (fresh || visible.length > 0 || (tucked && hold !== 'presenting' && due.length > 0));
  useEffect(() => {
    if (!watching) {
      if (!exiting) hoverRef.current(false);
      return;
    }
    let stop = false;
    let timer = 0;
    // Sync cursor read + adaptive cadence: snappy first hit when cold, quiet while already over
    // (DOM mouseenter/leave owns most of that path). Same hit quality, far less IPC waste.
    const check = () => {
      if (stop || document.hidden) return;
      const point = api.overlayCursorSync();
      if (!point) return;
      const hit = !!document.elementFromPoint(point.x, point.y)?.closest('.pop, .edge-tab');
      hoverRef.current(hit);
      const next = hit ? 120 : 32;
      timer = window.setTimeout(check, next);
    };
    check();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [watching, exiting]);

  // a peek you never touch tucks itself back
  useEffect(() => {
    if (!peek) return;
    const t = setTimeout(() => !over.current && setPeek(false), 10_000);
    return () => clearTimeout(t);
  }, [peek]);

  const leave = (id: string, how: Leave, action: () => Promise<unknown>) => {
    // Paint the leave state before the note drops out of `due`. Packaged Electron
    // often skips the exit when setState and the IPC update land in the same frame.
    flushSync(() => {
      setLeaving((l) => ({ ...l, [id]: how }));
      setActive(null);
    });
    // Keep the overlay focusable while the exit plays. Flipping ignore/focusable
    // mid-animation freezes the transparent window on Windows and Mac installs.
    requestAnimationFrame(() => {
      void action();
    });
  };

  // the note you clicked takes the keyboard: d done, s snooze, 1-4 pick a time, esc lets go
  const activate = (id: string) => {
    if (active !== id) void api.overlayFocus();
    setActive(id);
  };

  const pinAt = (id: string, x: number, y: number) => {
    const at = {
      x: Math.round(Math.min(Math.max(x, 8), window.innerWidth - NOTE_W - 8)),
      y: Math.round(Math.min(Math.max(y, 8), window.innerHeight - 140)),
    };
    void api.pin(id, at);
    return at;
  };

  // sounds only when switched on, and never while held (quiet hours, Focus, presenting)
  const sound = (k: PaperSound) => {
    if (settings?.sound && !hold) play(k);
  };
  useEffect(() => {
    if (settings?.sound) preloadSounds();
  }, [settings?.sound]);

  const release = () => setActive(null);
  const drag = (v: boolean) => {
    dragging.current = v;
  };
  const presets = snoozePresets(new Date(), settings ?? undefined);
  const common = {
    sound,
    side,
    tucked,
    presets,
    settings: settings ?? DEFAULT_SETTINGS,
    onLeave: leave,
    onHover: hover,
    onActivate: activate,
    onRelease: release,
    onDrag: drag,
    onPin: pinAt,
  };

  return (
    <div className="overlay">
      <div className={`stack ${side}`}>
        {!tucked && waited > 1 && (
          <motion.div className="waited" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
            {waited} notes waited for you
          </motion.div>
        )}
        <AnimatePresence
          onExitComplete={() => {
            // Drop leave flags for notes that already left the due list so hover polling resumes.
            setLeaving((current) => {
              const next = { ...current };
              for (const id of Object.keys(next)) {
                if (!dueBefore.current.has(id)) delete next[id];
              }
              return next;
            });
            // The exiting note can still be in the document when this runs, so check again
            // once it has been removed. The edge tab must stay if notes are only tucked away.
            const hideIfEmpty = () => {
              if (!document.querySelector('.pop') && !document.querySelector('.edge-tab')) {
                hoverRef.current(false);
                void api.overlayIdle();
              }
            };
            hideIfEmpty();
            requestAnimationFrame(hideIfEmpty);
          }}
        >
          {/* one list for stacked and pinned notes: pinning must never unmount a note (that would play its exit) */}
          {visible.map((n, i) => (
            <DeskNote key={n.id} note={n} index={i} leaving={leaving[n.id]} active={active === n.id} pile={n === together[0] ? under : []} fromPile={fromPile.has(n.id)} onSpread={() => setSpread(true)} {...common} />
          ))}
          {fresh && <UpdateDeskNote key="update" u={upd} side={side} onHover={hover} />}
        </AnimatePresence>
        {!tucked && shown.length > MAX_VISIBLE && <div className="more">+{shown.length - MAX_VISIBLE} more on your wall</div>}
      </div>
      <AnimatePresence>
        {tucked && hold !== 'presenting' && due.length > 0 && (
          <motion.button
            key="tab"
            className={`edge-tab ${side}`}
            initial={{ x: 60 * (side === 'right' ? 1 : -1), opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 60 * (side === 'right' ? 1 : -1), opacity: 0 }}
            transition={{ type: 'spring', stiffness: 240, damping: 24 }}
            onMouseEnter={() => hover(true)}
            onMouseLeave={() => hover(false, false)}
            onClick={() => setPeek(true)}
            title={hold === 'focus' ? 'Focus is on. Your notes are waiting here.' : 'Quiet hours. Your notes are waiting here.'}
          >
            <motion.span key={due.length} className="hand" initial={{ rotate: -6 }} animate={{ rotate: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 8 }}>
              {due.length}
            </motion.span>
            <small>{due.length === 1 ? 'note' : 'notes'}</small>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

function DeskNote({
  note,
  index,
  sound,
  side,
  tucked,
  leaving,
  active,
  presets,
  settings,
  onLeave,
  onHover,
  onActivate,
  onRelease,
  onDrag,
  onPin,
  pile,
  fromPile,
  onSpread,
}: {
  note: Note;
  index: number;
  pile: Note[];
  fromPile: boolean;
  onSpread: () => void;
  sound: (k: PaperSound) => void;
  side: 'left' | 'right';
  tucked: boolean;
  leaving?: Leave;
  active: boolean;
  presets: ReturnType<typeof snoozePresets>;
  settings: Settings;
  onLeave: (id: string, how: Leave, action: () => Promise<unknown>) => void;
  onHover: (v: boolean) => void;
  onActivate: (id: string) => void;
  onRelease: () => void;
  onDrag: (v: boolean) => void;
  onPin: (id: string, x: number, y: number) => { x: number; y: number };
}) {
  const [snoozing, setSnoozing] = useState(false);
  const el = useRef<HTMLDivElement>(null);
  const base = useRef({ x: 0, y: 0 });
  // drag offset; zeroed the moment the note takes its pinned spot so it doesn't jump
  const dx = useMotionValue(0);
  const dy = useMotionValue(0);
  const [pin, setPin] = useState(note.pin);
  useEffect(() => setPin(note.pin), [note.pin]);
  const still = useReducedMotion();
  const away = side === 'right' ? 1 : -1;
  const due = note.dueAt ? new Date(note.dueAt) : new Date();
  // water comes round all day: say where today stands, not how many days in a row
  const many = isManyTimes(note);
  const count = countOn(note, dayKey(new Date()));
  const goal = goalToday(note, new Date(), settings);
  // a note left waiting moves now and then, like paper near an open window
  const [breezy, setBreezy] = useState(false);
  useEffect(() => {
    const check = () => setBreezy(!!note.dueAt && Date.now() - +new Date(note.dueAt) > 5 * 60_000);
    check();
    const t = setInterval(check, 30_000);
    return () => clearInterval(t);
  }, [note.dueAt]);

  // a habit isn't thrown away when done: it gets an ink stamp, then lifts off until next time
  const habit = note.repeat.kind !== 'none';
  const [stamped, setStamped] = useState(false);
  const done = () => {
    if (leaving || stamped) return;
    if (!habit) {
      sound('scrunch');
      return onLeave(note.id, 'done', () => api.done(note.id));
    }
    setStamped(true);
    sound('stamp');
    setTimeout(() => onLeave(note.id, 'stamp', () => api.done(note.id)), still ? 150 : 750);
  };
  const snooze = (at: Date) => {
    sound('fold');
    onLeave(note.id, 'snooze', () => api.snoozeUntil(note.id, at));
  };
  // a soft slide as it lands (not for notes already pinned when the layer loads)
  useEffect(() => {
    if (!note.pin && !tucked && !fromPile) sound('arrive');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!active) return;
    const key = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'd') done();
      else if (k === 's') setSnoozing((v) => !v);
      else if (snoozing && /^[1-4]$/.test(k) && presets[+k - 1]) snooze(presets[+k - 1].at);
      else if (k === 'escape') {
        setSnoozing(false);
        onRelease();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  // done: scrunch into a ball, then toss toward the tray; snooze: fold off the edge;
  // tucked: slip away quietly. Full keyframes kept — packaged jank is fixed by not
  // flipping overlay ignore/focus mid-exit and by turning layout off while leaving.
  const exit = !leaving && tucked
    ? { x: 300 * away, opacity: 0, transition: { duration: 0.25, ease: 'easeIn' as const } }
    : leaving === 'stamp'
      ? { y: -36, opacity: 0, transition: { duration: 0.4, ease: 'easeIn' as const } }
    : leaving === 'snooze'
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

  // where the note sits right now, ignoring transforms (tilt, drag offset)
  const measure = () => {
    if (pin) {
      base.current = { ...pin };
      return;
    }
    const n = el.current;
    const parent = n?.offsetParent as HTMLElement | null;
    if (!n || !parent) return;
    const r = parent.getBoundingClientRect();
    base.current = { x: r.left + n.offsetLeft, y: r.top + n.offsetTop };
  };
  const dropped = (_e: unknown, info: PanInfo) => {
    onDrag(false);
    if (Math.hypot(info.offset.x, info.offset.y) < 6) return;
    const at = onPin(note.id, base.current.x + info.offset.x, base.current.y + info.offset.y);
    flushSync(() => setPin(at));
    sound('tap');
    dx.set(0);
    dy.set(0);
  };

  return (
    <motion.div
      ref={el}
      className={`pop${pin ? ' pinned' : ''}${active ? ' active' : ''}${leaving ? ' leaving' : ''}`}
      // Layout fights the exit on packaged transparent windows and makes Done look like a lag then vanish.
      layout={!pin && !leaving}
      style={{ x: dx, y: dy, originY: 0, ...(pin ? { left: pin.x, top: pin.y } : {}) }}
      initial={note.pin ? false : fromPile ? { y: 10, x: 6 * away, rotate: note.look.tilt + 3 * away, opacity: 0.4, scale: 0.97 } : { y: -180, x: 30 * away, rotate: -14 * away, opacity: 0 }}
      animate={leaving ? false : { y: 0, x: 0, rotate: note.look.tilt, opacity: 1, scale: 1 }}
      exit={exit}
      transition={{ type: 'spring', stiffness: 260, damping: 16, delay: note.pin || leaving ? 0 : index * 0.12 }}
      // peel: lifts a little under the finger, comes right off when dragged
      whileHover={leaving ? undefined : { y: -2, transition: { duration: 0.2 } }}
      whileDrag={{ scale: 1.04, rotate: note.look.tilt + 2 * away, cursor: 'grabbing' }}
      drag={!leaving}
      dragMomentum={false}
      onDragStart={() => {
        measure();
        onDrag(true);
      }}
      onDragEnd={dropped}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      // Activate after the click. Doing it on pointerdown shows the shortcut hint,
      // which changes the note size; the layout animation then moves Done / Snooze
      // out from under the pointer before mouseup, so the click lands on the paper.
      onClick={() => onActivate(note.id)}
    >
      {/* settle: one small swing on the tape after landing */}
      <motion.div
        initial={{ rotate: 0 }}
        animate={{ rotate: note.pin || still ? 0 : [0, 3.5 * away, -2 * away, 1 * away, 0] }}
        transition={{ duration: 1.1, delay: 0.35 + index * 0.12, ease: 'easeOut' }}
        style={{ originY: 0 }}
      >
        <motion.div
          animate={breezy && !still && !active && !leaving ? { rotate: [0, 1.6, -1.1, 0.5, 0] } : { rotate: 0 }}
          transition={breezy && !still && !leaving ? { duration: 2.4, repeat: Infinity, repeatDelay: 11, ease: 'easeInOut' } : { duration: 0.3 }}
          style={{ originY: 0 }}
        >
        <div className="pile-host">
        {pile.length > 0 && (
          <div className="pile" aria-hidden>
            {pile.slice(0, 2).map((p, k) => (
              <motion.div
                key={p.id}
                className={`pile-sheet p-${p.paper}`}
                style={{ background: p.paper === 'sticky' ? `var(--${p.color})` : undefined }}
                initial={{ opacity: 0, rotate: 0, x: 0, y: 0 }}
                animate={{ opacity: 1, rotate: (k ? -4 : 3.5) * away, x: (k ? -5 : 6) * away, y: k ? 9 : 5 }}
                transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.25 + k * 0.08 }}
              />
            ))}
          </div>
        )}
        <Paper paper={note.paper} color={note.color} look={note.look} tilt={false} sticker={stickerOf(note)} stickerSize={64}>
          <div className="k">
            <span className="live" /> NOW · {fmtTime(due).toUpperCase()}
            {active && <span className="keys">{snoozing ? '1–4 · esc' : 'd · s'}</span>}
          </div>
          <ScrollArea className="pop-words" cap>
          <h3 className={`hand sz-${handSize(note.text)}`}>
            <motion.span
              className="write"
              initial={note.pin ? false : { clipPath: 'inset(-30% 100% -30% -30%)' }}
              animate={{ clipPath: 'inset(-30% -30% -30% -30%)' }}
              transition={{ duration: 0.7, delay: 0.4 + index * 0.12, ease: 'easeOut' }}
            >
              {note.text}
            </motion.span>
          </h3>
          </ScrollArea>
          {(note.link || (note.items?.length ?? 0) > 0) && (
            <div className="extras">
              {note.link && <LinkChip url={note.link} />}
              {(note.items?.length ?? 0) > 0 && <Checklist items={note.items!} max={5} onToggle={(i) => toggleItem(note, i) && setTimeout(done, 400)} />}
            </div>
          )}
          {many && !stamped && count > 0 && <p>{count < goal ? `${count} of ${goal} today` : `${count} today already`}</p>}
          {stamped && (
            <div className="pressed">
              <Stamp size={54} angle={(note.look.tearSeed % 24) - 12} press={!still} />
              {many && <span className="hand">{count + 1} today</span>}
            </div>
          )}
          {note.snoozeCount > 1 && <p>{note.snoozeCount >= 5 ? 'this one keeps coming back. tomorrow morning?' : note.snoozeCount >= 3 ? 'still on your mind. that\'s okay.' : 'no rush, it\'ll keep.'}</p>}

          <AnimatePresence mode="wait" initial={false}>
            {snoozing ? (
              <motion.div key="opts" className="opts" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                {presets.map((p) => (
                  <button key={p.label} onClick={() => snooze(p.at)}>
                    {p.label}
                    <span>{fmtTime(p.at)}</span>
                  </button>
                ))}
              </motion.div>
            ) : (
              <motion.div key="row" className="row" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <button onClick={() => setSnoozing(true)}>snooze</button>
                <button className="p" onClick={done}>
                  done
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </Paper>
        </div>
        {pile.length > 0 && (
          <button className="pile-more" onPointerDown={(e) => e.stopPropagation()} onClick={onSpread}>
            +{pile.length} underneath · <u>spread out</u>
          </button>
        )}
        </motion.div>
      </motion.div>
    </motion.div>
  );
}
