/**
 * Notes keep their shape: the lines, numbers, indents and gaps someone typed are theirs.
 * Small helpers for text that has more than one line.
 */

const MARK = /^(\s*)(?:(\d{1,3})([.)])|([-*•]))(\s+)(\[[ xX]?\]\s*)?(.*)$/;
/** "1. ", "2) ", "- ", "* ", "• " at the start of a line */
export const isListLine = (line: string) => /^\s*(?:\d{1,3}[.)]|[-*•]|\[[ xX]?\])\s+\S/.test(line);

/** One edit to a text box: what it says now, and where the caret goes. */
export interface Edit {
  value: string;
  caret: number;
}

/**
 * Enter inside a list writes the next number or dash, the way people expect a list to behave.
 * On an empty item it ends the list instead. Null when the caret isn't on a list line,
 * so Enter can mean what it usually means.
 */
export function nextListLine(value: string, caret: number): Edit | null {
  const from = value.lastIndexOf('\n', caret - 1) + 1;
  const nl = value.indexOf('\n', caret);
  const to = nl === -1 ? value.length : nl;
  const m = value.slice(from, to).match(MARK);
  if (!m) return null;
  const [, indent, num, dot, bullet, gap, box = '', words] = m;
  const head = to - words.length;
  // before the words: a plain new line is what they mean
  if (caret < head) return null;
  if (!words.trim()) return { value: value.slice(0, from) + value.slice(to), caret: from };
  const mark = `${indent}${num ? `${Number(num) + 1}${dot}` : bullet}${gap}${box ? '[ ] ' : ''}`;
  const rest = value.slice(caret).replace(/^[ \t]+/, '');
  return { value: `${value.slice(0, caret)}\n${mark}${rest}`, caret: caret + 1 + mark.length };
}

/** The first line with words, for places with room for one line (the tray, a search result). */
export function firstLine(text: string): string {
  return text.split('\n').find((l) => l.trim())?.trim() ?? '';
}

/** How much room the words need: a short line still takes a whole line. */
export function heft(text: string): number {
  const lines = text.split('\n');
  return lines.length === 1 ? text.length : lines.reduce((a, l) => a + Math.max(l.length, 20), 0);
}

export type HandSize = 'xl' | 'l' | 'm' | 's' | 'xs';

/** Handwriting shrinks as there's more to say, like on a real sticky. */
export function handSize(text: string): HandSize {
  const n = heft(text);
  if (n <= 22) return 'xl';
  if (n <= 48) return 'l';
  if (n <= 90) return 'm';
  if (n <= 160) return 's';
  return 'xs';
}
