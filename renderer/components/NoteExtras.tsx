'use client';

import { motion } from 'motion/react';
import { linkLabel, type CheckItem } from '@shared/extras';
import type { Note } from '@shared/types';
import { api } from '@/lib/api';

/** The link a note is about. One click opens it in the browser. */
export function LinkChip({ url, still = false }: { url: string; still?: boolean }) {
  const label = linkLabel(url);
  if (still) {
    return (
      <span className="link-chip still" title={url}>
        <LinkIcon />
        <span className="lbl">{label}</span>
      </span>
    );
  }
  return (
    <button
      className="link-chip"
      title={`open ${url}`}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        void api.openLink(url);
      }}
    >
      <LinkIcon />
      <span className="lbl">{label}</span>
      <svg className="lk-go" viewBox="0 0 12 12" aria-hidden><path d="M4 8l4-4M4.5 4H8v3.5" /></svg>
    </button>
  );
}

function LinkIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden>
      <path d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2.1-2.1a2.6 2.6 0 0 0-3.7-3.7l-.9.9" />
      <path d="M9.2 6.8a2.6 2.6 0 0 0-3.7 0L3.4 8.9a2.6 2.6 0 0 0 3.7 3.7l.9-.9" />
    </svg>
  );
}

/** A few steps, ticked by hand. */
export function Checklist({ items, onToggle, max = 6 }: { items: CheckItem[]; onToggle?: (i: number) => void; max?: number }) {
  const shown = items.slice(0, max);
  const left = items.length - shown.length;
  const done = items.filter((i) => i.done).length;
  return (
    <div className="checklist">
      {shown.map((it, i) => (
        <button
          key={i}
          className={`ck ${it.done ? 'on' : ''}`}
          disabled={!onToggle}
          role="checkbox"
          aria-checked={it.done}
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onToggle?.(i);
          }}
        >
          <span className="box" aria-hidden>
            <motion.svg viewBox="0 0 14 14" initial={false} animate={{ opacity: it.done ? 1 : 0, scale: it.done ? 1 : 0.6 }} transition={{ type: 'spring', stiffness: 500, damping: 22 }}>
              <path d="M2.5 7.5l3 3L12 3" />
            </motion.svg>
          </span>
          <span className="tx">{it.text}</span>
        </button>
      ))}
      {left > 0 && <span className="ck-more">+{left} more</span>}
      {items.length > 1 && <span className="ck-count">{done}/{items.length}</span>}
    </div>
  );
}

/** Tick one item. Returns true when that was the last one, so the caller can finish the note its own way. */
export function toggleItem(note: Note, i: number): boolean {
  const items = (note.items ?? []).map((it, k) => (k === i ? { ...it, done: !it.done } : it));
  void api.updateNote(note.id, { items });
  return items.length > 0 && items.every((it) => it.done) && !note.items?.[i]?.done;
}
