'use client';

import { useId } from 'react';
import { motion } from 'motion/react';

/**
 * A small hand-inked mark: a slightly uneven ring with a tick, pressed at an angle.
 * `press` plays the stamp landing (used once, when a habit is finished).
 */
export function Stamp({ size = 18, angle = -12, press = false, label }: { size?: number; angle?: number; press?: boolean; label?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <motion.span
      className="stamp"
      style={{ width: size, height: size, rotate: angle }}
      initial={press ? { scale: 1.9, opacity: 0 } : false}
      animate={{ scale: 1, opacity: 1 }}
      transition={press ? { type: 'spring', stiffness: 520, damping: 20 } : undefined}
      aria-label={label ?? 'done'}
    >
      <svg viewBox="0 0 40 40" width={size} height={size}>
        <filter id={`ink${id}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={Math.abs(angle) * 7} />
          <feDisplacementMap in="SourceGraphic" scale="2.2" />
        </filter>
        <g filter={`url(#ink${id})`} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 3.5c9.4 0 16.6 7.2 16.4 16.6-.2 9.2-7.6 16.4-16.6 16.3C10.6 36.3 3.4 29 3.6 19.8 3.8 10.6 11 3.4 20 3.5z" strokeWidth="3" />
          <path d="M12.5 20.5l5.2 5.1 10-11.4" strokeWidth="3.6" />
        </g>
      </svg>
      {label && <b>{label}</b>}
    </motion.span>
  );
}
