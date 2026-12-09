/**
 * Stickers: small hand-drawn things stuck on notes and around the wall.
 * A note gets one from its words (water, coffee, reading, planning, focus),
 * or the one you picked; 'none' means you'd rather it stayed plain.
 */
export const STICKERS = ['water', 'coffee', 'books', 'plan', 'focus', 'candle', 'wish', 'ghost'] as const;
export type StickerName = (typeof STICKERS)[number];
export type StickerChoice = StickerName | 'none';

const WORDS: [StickerName, RegExp][] = [
  ['water', /\b(water|hydrat|sip|bottle)/i],
  ['coffee', /\b(coffee|tea|chai|break|lunch|snack|stretch|walk)/i],
  ['plan', /\b(plan|top 3|priorit|tomorrow'?s|todo|to-do|list|goals?|okr|roadmap|tracker|agenda)/i],
  ['focus', /\b(focus|deep work|deadline|ship|submit|finish|deliver|launch)/i],
  ['books', /\b(read|doc|docs|report|notes|review|learn|study|research|write|draft|deck|slides)/i],
  ['candle', /\b(wind|unwind|breathe|calm|meditat|rest|log ?off)/i],
];

export function stickerFor(text: string): StickerName | null {
  for (const [s, re] of WORDS) if (re.test(text)) return s;
  return null;
}

/** What a note shows: the one picked, none if turned off, otherwise one from its words. */
export function stickerOf(n: { text: string; sticker?: StickerChoice | null }): StickerName | null {
  if (n.sticker === 'none') return null;
  return n.sticker ?? stickerFor(n.text);
}
