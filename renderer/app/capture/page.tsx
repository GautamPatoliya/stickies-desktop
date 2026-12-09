'use client';

import { stickerFor } from '@shared/stickers';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { api } from '@/lib/api';
import { Paper } from '@/components/Paper';
import { parseInput } from '@shared/parse';
import { randomLook, rng } from '@shared/look';
import { PAPERS, type Paper as PaperKind } from '@shared/types';

type Phase = 'open' | 'stuck' | 'gone';

/** ⌘⇧Space / Ctrl+Shift+Space: a blank note under the cursor. Enter sticks it, Esc tosses it. */
export default function Capture() {
  const [text, setText] = useState('');
  const [paper, setPaper] = useState<PaperKind>('sticky');
  const [phase, setPhase] = useState<Phase>('open');
  const [round, setRound] = useState(0);
  // first paint is prerendered, so it must be stable; later notes get a fresh look
  const look = useMemo(() => (round === 0 ? randomLook(rng(42)) : randomLook()), [round]);
  const ta = useRef<HTMLTextAreaElement>(null);
  const parsed = text.trim() ? parseInput(text) : null;

  useEffect(() => {
    document.documentElement.classList.add('clear');
    const offOpen = api.on('capture:open', (p) => {
      const d = p as { paper?: PaperKind };
      if (d?.paper) setPaper(d.paper);
      setPhase('open');
      setRound((r) => r + 1);
      setTimeout(() => ta.current?.focus(), 30);
    });
    const offDismiss = api.on('capture:dismiss', () => setPhase((p) => (p === 'open' ? 'gone' : p)));
    ta.current?.focus();
    return () => {
      offOpen();
      offDismiss();
    };
  }, []);

  const stick = async () => {
    if (!parsed) return;
    setPhase('stuck');
    await api.createNote({ text: parsed.title, dueAt: parsed.dueAt?.toISOString() ?? null, repeat: parsed.repeat, paper, color: parsed.color });
    setText('');
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void stick();
    } else if (e.key === 'Escape') {
      setPhase('gone');
    } else if (e.key === 'Tab') {
      e.preventDefault();
      setPaper((p) => PAPERS[(PAPERS.indexOf(p) + (e.shiftKey ? PAPERS.length - 1 : 1)) % PAPERS.length]);
    }
  };

  return (
    <div className="capture">
      <AnimatePresence onExitComplete={() => void api.hideCapture()}>
        {phase !== 'gone' && (
          <motion.div
            key={round}
            initial={{ y: 60, opacity: 0, rotate: 4, scale: 0.96 }}
            animate={
              phase === 'stuck'
                ? { y: -40, opacity: 0, scale: 0.9, rotate: -4, transition: { duration: 0.45, delay: 0.25, ease: 'easeIn' } }
                : { y: 0, opacity: 1, rotate: look.tilt, scale: 1 }
            }
            exit={{ y: 50, opacity: 0, rotate: 6, transition: { duration: 0.22 } }}
            transition={{ type: 'spring', stiffness: 320, damping: 22 }}
            onAnimationComplete={() => {
              if (phase === 'stuck') {
                setPhase('gone');
                setRound((r) => r + 1);
              }
            }}
          >
            {/* tape "slaps" on when stuck */}
            <motion.div animate={phase === 'stuck' ? { scale: [1, 1.04, 1] } : {}} transition={{ duration: 0.25 }}>
              <Paper paper={paper} color={parsed?.color ?? 'butter'} look={look} tilt={false} sticker={stickerFor(parsed?.title ?? '')}>
                <textarea
                  ref={ta}
                  value={text}
                  placeholder="write anything…"
                  rows={3}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={onKey}
                  spellCheck={false}
                />
                <div className="parse">{parsed ? parsed.summary : 'try “send the report at 4pm” or “water every 2h”'}</div>
                <div className="foot">
                  <span>↵ stick · esc toss</span>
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
