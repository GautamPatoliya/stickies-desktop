import type { KeyboardEvent } from 'react';
import { nextListLine } from '@shared/lines';

/** True when Enter would continue a list at the caret, so the hint can say so. */
export const inList = (t: HTMLTextAreaElement) => t.selectionStart === t.selectionEnd && nextListLine(t.value, t.selectionStart) !== null;

/**
 * Enter while writing a note. In a list it writes the next number or dash; anywhere else it's
 * "done writing". Shift+Enter is always a new line, ⌘/Ctrl+Enter always finishes.
 */
export function onNoteEnter(e: KeyboardEvent<HTMLTextAreaElement>, finish: () => void): void {
  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
  const t = e.currentTarget;
  const force = e.metaKey || e.ctrlKey;
  const next = !force && t.selectionStart === t.selectionEnd ? nextListLine(t.value, t.selectionStart) : null;
  if (next) {
    e.preventDefault();
    // change only what differs, through the browser's own editing, so undo still works
    const was = t.value;
    let a = 0;
    while (a < was.length && a < next.value.length && was[a] === next.value[a]) a++;
    let b = 0;
    while (b < was.length - a && b < next.value.length - a && was[was.length - 1 - b] === next.value[next.value.length - 1 - b]) b++;
    t.setSelectionRange(a, was.length - b);
    const text = next.value.slice(a, next.value.length - b);
    document.execCommand(text ? 'insertText' : 'delete', false, text);
    t.setSelectionRange(next.caret, next.caret);
    return;
  }
  if (e.shiftKey) return;
  e.preventDefault();
  finish();
}

/** "⌘↵" on a Mac, "ctrl ↵" elsewhere. */
export const forceKey = () => (typeof window !== 'undefined' && (window.stickies?.platform === 'darwin' || /Mac/.test(navigator.platform)) ? '⌘↵' : 'ctrl ↵');
