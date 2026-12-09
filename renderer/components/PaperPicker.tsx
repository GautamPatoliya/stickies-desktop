'use client';

import { motion } from 'motion/react';
import { PAPERS, type NoteColor, type Paper } from '@shared/types';

const NAMES: Record<Paper, string> = { sticky: 'sticky', notebook: 'notebook page', grid: 'graph paper', kraft: 'kraft', card: 'index card' };

/**
 * Tiny paper swatches. The picked one lifts and gets an ink dot underneath.
 * The swatch shape (torn notebook edge etc.) is drawn on an inner element, so it can never
 * clip the selection mark: that is what made "notebook" look unselectable before.
 */
export function PaperPicker({ value, onChange, size = 'sm', stickyColor }: { value: Paper; onChange: (p: Paper) => void; size?: 'sm' | 'md'; stickyColor?: NoteColor }) {
  return (
    <div className={`paper-pick ${size}`} role="radiogroup" aria-label="paper">
      {PAPERS.map((p) => {
        const on = value === p;
        return (
          <button key={p} role="radio" aria-checked={on} aria-label={NAMES[p]} data-t={NAMES[p]} className={on ? 'on' : ''} onClick={() => onChange(p)}>
            <motion.i className={`sw-${p}`} style={p === 'sticky' && stickyColor ? { background: `var(--${stickyColor})` } : undefined} animate={{ y: on ? -3 : 0, rotate: on ? -4 : 0 }} transition={{ type: 'spring', stiffness: 500, damping: 22 }} />
            {on && <motion.b layoutId={`paper-dot-${size}`} className="dot" transition={{ type: 'spring', stiffness: 600, damping: 30 }} />}
          </button>
        );
      })}
    </div>
  );
}
