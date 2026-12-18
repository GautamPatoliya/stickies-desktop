'use client';

import { stickerFor } from '@shared/stickers';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { api } from '@/lib/api';
import { Paper } from '@/components/Paper';
import { parseInput } from '@shared/parse';
import { linkLabel, splitNote } from '@shared/extras';
import { handSize } from '@shared/lines';
import { onNoteEnter } from '@/lib/note-keys';
import { ScrollArea } from '@/components/ScrollArea';
import { randomLook, rng } from '@shared/look';
import { PAPERS, type Paper as PaperKind } from '@shared/types';

type Phase = 'open' | 'stuck' | 'gone';

/** ⌘⇧Space / Ctrl+Shift+Space: a blank note under the cursor. Enter sticks it, Esc tosses it. */
export default function Capture() {
  // Start gone so the first shortcut opens with an enter animation instead of a remount flicker.
  const [text, setText] = useState('');
  const [paper, setPaper] = useState<PaperKind>('sticky');
  const [phase, setPhase] = useState<Phase>('gone');
  const [round, setRound] = useState(0);
  const [dragging, setDragging] = useState(false);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const dragRef = useRef<{ ox: number; oy: number } | null>(null);
  const look = useMemo(() => (round === 0 ? randomLook(rng(42)) : randomLook()), [round]);
  const ta = useRef<HTMLTextAreaElement>(null);
  // same reading as the composer: link and steps lifted out, everything else as typed
  const split = splitNote(text);
  const parsed = text.trim() ? parseInput(split.body || (split.link ? linkLabel(split.link) : 'checklist')) : null;

  useEffect(() => {
    document.documentElement.classList.add('clear');
    const offOpen = api.on('capture:open', (p) => {
      const d = p as { paper?: PaperKind };
      if (d?.paper) setPaper(d.paper);
      // Already open: just refocus. Remounting (new key) was the reopen flicker.
      if (phaseRef.current === 'open') {
        requestAnimationFrame(() => ta.current?.focus());
        return;
      }
      setText('');
      setRound((r) => r + 1);
      setPhase('open');
      setTimeout(() => ta.current?.focus(), 40);
    });
    const offDismiss = api.on('capture:dismiss', () => {
      // Don't toss the note if blur fires mid-drag (Windows can do that while moving the window).
      if (dragRef.current) return;
      setPhase((p) => (p === 'open' ? 'gone' : p));
    });
    return () => {
      offOpen();
      offDismiss();
    };
  }, []);

  const stick = async () => {
    if (!parsed) return;
    setPhase('stuck');
    await api.createNote({ text: parsed.title, dueAt: parsed.dueAt?.toISOString() ?? null, repeat: parsed.repeat, paper, color: parsed.color, link: split.link, items: split.items });
    setText('');
  };

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter') {
      onNoteEnter(e, () => void stick());
    } else if (e.key === 'Escape') {
      setPhase('gone');
    } else if (e.key === 'Tab') {
      e.preventDefault();
      setPaper((p) => PAPERS[(PAPERS.indexOf(p) + (e.shiftKey ? PAPERS.length - 1 : 1)) % PAPERS.length]);
    }
  };

  const endDrag = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragging(false);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (phase !== 'open' || e.button !== 0) return;
    const t = e.target as HTMLElement;
    // Type and read the footer; grab anywhere else on the note (tape, margins, paper).
    if (t.closest('textarea, .cap-write, .parse, .foot, a, button')) return;
    e.preventDefault();
    dragRef.current = { ox: e.clientX, oy: e.clientY };
    setDragging(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    api.captureMove(e.screenX - d.ox, e.screenY - d.oy);
  };

  return (
    <div className="capture">
      <AnimatePresence onExitComplete={() => void api.hideCapture()}>
        {phase !== 'gone' && (
          <motion.div
            key={round}
            className={`capture-sheet${dragging ? ' dragging' : ''}`}
            initial={{ y: 48, opacity: 0, rotate: 3, scale: 0.97 }}
            animate={
              phase === 'stuck'
                ? { y: -36, opacity: 0, scale: 0.92, rotate: -3, transition: { duration: 0.4, delay: 0.2, ease: 'easeIn' } }
                : { y: 0, opacity: 1, rotate: look.tilt, scale: 1 }
            }
            exit={{ y: 40, opacity: 0, rotate: 4, transition: { duration: 0.2 } }}
            transition={{ type: 'spring', stiffness: 340, damping: 24 }}
            onAnimationComplete={() => {
              if (phase === 'stuck') setPhase('gone');
            }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <motion.div animate={phase === 'stuck' ? { scale: [1, 1.03, 1] } : {}} transition={{ duration: 0.22 }}>
              <Paper paper={paper} color={parsed?.color ?? 'butter'} look={look} tilt={false} sticker={stickerFor(parsed?.title ?? '')}>
                <ScrollArea className="cap-write nodrag" cap>
                <textarea
                  ref={ta}
                  className={`nodrag sz-${handSize(text)}`}
                  value={text}
                  placeholder="write anything…"
                  rows={3}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={onKey}
                  spellCheck={false}
                />
                </ScrollArea>
                <div className="parse nodrag">{parsed ? parsed.summary : 'try “send the report at 4pm” or “water every 2h”'}</div>
                <div className="foot nodrag">
                  <span>↵ stick · ⇧↵ line · esc toss</span>
                  <span>tab · {paper}</span>
                </div>
              </Paper>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
