/**
 * What a note can carry besides its words: one link, and a small checklist.
 * Both are written in the note itself ("review https://… at 3", "- step one") and split out here.
 */

export interface CheckItem {
  text: string;
  done: boolean;
}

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

export function splitNote(input: string): SplitNote {
  const items: CheckItem[] = [];
  const rest: string[] = [];
  for (const line of input.split(/\r?\n/)) {
    const m = line.match(ITEM_RE);
    if (m && m[2]) items.push({ text: m[2].trim(), done: /x/i.test(m[1] ?? '') });
    else if (line.trim()) rest.push(line.trim());
  }
  let body = rest.join(' ');
  const found = body.match(URL_RE);
  const link = safeLink(found?.[0]);
  if (found) body = body.replace(found[0], ' ');
  body = body.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim();
  return { body, link, items: items.slice(0, 20) };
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
    .slice(0, 20)
    .map((i) => ({ text: i.text.trim().slice(0, 200), done: !!i.done }));
}
