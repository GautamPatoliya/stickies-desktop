/**
 * What a note can carry besides its words: one link, and a small checklist.
 * Both are written in the note itself ("review https://… at 3", "- step one") and split out here.
 */

export interface CheckItem {
  text: string;
  done: boolean;
}

const MAX_ITEMS = 100;
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"']+/i;
// "- step", "* step", "• step", "[ ] step", "- [x] step"
const ITEM_RE = /^\s*(?:[-*•]\s+|(?=\[[ xX]?\]))(?:\[([ xX]?)\]\s*)?(.*\S)\s*$/;

/** Only web links. Anything else (file:, javascript:, mailto:) is never opened. */
export function safeLink(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let u = raw.trim().replace(/[.,;:!?)\]]+$/, '');
  if (/^www\./i.test(u)) u = `https://${u}`;
  try {
    const url = new URL(u);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** A short, readable name for a link: "github.com/acme/app/pull/12". */
export function linkLabel(url: string, max = 34): string {
  try {
    const u = new URL(url);
    const s = (u.host.replace(/^www\./, '') + u.pathname.replace(/\/$/, '')).replace(/\/+/g, '/');
    return s.length > max ? `${s.slice(0, max - 1)}…` : s;
  } catch {
    return url.slice(0, max);
  }
}

export interface SplitNote {
  /** the words, without the link or the checklist: this is what times are read from */
  body: string;
  link: string | null;
  items: CheckItem[];
}

/**
 * Everything stays as typed: line breaks, numbers, indents, gaps. Only two things are lifted out,
 * a link, and the "- steps" a note ends with (steps in the middle of other lines stay where they are).
 */
export function splitNote(input: string): SplitNote {
  const lines = input.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trimEnd());
  const items: CheckItem[] = [];
  let end = lines.length;
  while (end > 0) {
    const m = lines[end - 1].match(ITEM_RE);
    if (m && m[2]) items.unshift({ text: m[2].trim(), done: /x/i.test(m[1] ?? '') });
    else if (lines[end - 1]) break;
    end--;
  }
  const rest = lines.slice(0, end);
  let link: string | null = null;
  for (let i = 0; i < rest.length && !link; i++) {
    const found = rest[i].match(URL_RE);
    link = safeLink(found?.[0]);
    if (!found || !link) continue;
    const at = found.index!;
    const before = rest[i].slice(0, at).trimEnd();
    const after = rest[i].slice(at + found[0].replace(/[.,;:!?]+$/, '').length).trimStart();
    rest[i] = before && after ? (/^[,.;:!?]/.test(after) ? before + after : `${before} ${after}`) : before || after;
    if (!rest[i].trim()) rest.splice(i, 1);
  }
  return { body: trimNote(rest.join('\n')), link, items: items.slice(0, MAX_ITEMS) };
}

/** Drops empty lines around a note, never anything inside it. */
export function trimNote(s: string): string {
  return s.replace(/^(?:[ \t]*\n)+/, '').trimEnd();
}

/** The other way round: what the composer shows when you edit a note. */
export function joinNote(n: { text: string; link?: string | null; items?: CheckItem[] }): string {
  let s = n.text;
  if (n.link) s += ` ${n.link}`;
  for (const i of n.items ?? []) s += `\n- ${i.done ? '[x] ' : ''}${i.text}`;
  return s;
}

export function normalizeItems(v: unknown): CheckItem[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((i): i is CheckItem => !!i && typeof i.text === 'string' && i.text.trim() !== '')
    .slice(0, MAX_ITEMS)
    .map((i) => ({ text: i.text.trim().slice(0, 500), done: !!i.done }));
}
