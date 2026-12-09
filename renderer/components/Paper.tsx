'use client';

import type { CSSProperties, ReactNode } from 'react';
import { pinOf, tearPath } from '@shared/look';
import { Pin } from './Pin';
import type { Note, NoteColor, NoteLook, Paper as PaperKind } from '@shared/types';

const TORN: Partial<Record<PaperKind, { bottom?: boolean; right?: boolean }>> = {
  notebook: { bottom: true },
  grid: { bottom: true },
  kraft: { bottom: true, right: true },
};

export interface PaperProps {
  paper: PaperKind;
  color: NoteColor;
  look: NoteLook;
  className?: string;
  /** keep the note's own tilt (false for straightened states) */
  tilt?: boolean;
  style?: CSSProperties;
  children: ReactNode;
  onDoubleClick?: () => void;
}

/** One piece of paper: sticky, notebook page, graph paper, kraft or index card. Tape and tear come from the saved look. */
export function Paper({ paper, color, look, className = '', tilt = true, style, children, onDoubleClick }: PaperProps) {
  const torn = TORN[paper];
  const vars = {
    '--tx': `${look.tapeX}%`,
    '--tw': `${look.tapeW}px`,
    '--tr': `${look.tapeAngle}deg`,
    background: paper === 'sticky' ? `var(--${color})` : undefined,
    clipPath: torn ? tearPath(look.tearSeed, torn) : undefined,
    ...style,
  } as CSSProperties;
  const pin = pinOf(look);
  const sheet = (
    <div className={`paper p-${paper} ${pin ? 'pinned' : ''} ${className}`} style={vars} onDoubleClick={onDoubleClick}>
      {children}
    </div>
  );
  const rot = tilt ? { transform: `rotate(${look.tilt}deg)` } : undefined;
  // clip-path also clips box-shadow, so torn paper gets its shadow from a wrapper
  return torn ? (
    <div className="paper-wrap torn" style={rot}>
      {sheet}
      {pin && <Pin color={pin} x={look.tapeX} />}
    </div>
  ) : (
    <div className="paper-wrap" style={rot}>
      {sheet}
      {pin && <Pin color={pin} x={look.tapeX} />}
    </div>
  );
}

export function NoteText({ note }: { note: Note }) {
  return <h3 className="hand">{note.text}</h3>;
}
