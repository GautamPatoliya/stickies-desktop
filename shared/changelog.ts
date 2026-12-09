/**
 * CHANGELOG.md is the one source of release notes: the updates screen, the update card,
 * the GitHub release text and the notes inside latest.yml all come from it.
 *
 *   ## 1.2.0 - 2027-01-20
 *   One line on what this version is about.
 *   ### Highlights            ← the card shows these (else the first three lines)
 *   * **Short lead.** One or two plain sentences.
 *   ### Any other heading
 *   * **Lead.** Sentence.
 */

export interface ReleaseItem {
  /** the bold start of the line, if any */
  lead?: string;
  text: string;
}

export interface ReleaseSection {
  title: string;
  items: ReleaseItem[];
}

export interface ReleaseBody {
  intro: string;
  sections: ReleaseSection[];
}

export interface Release extends ReleaseBody {
  version: string;
  date: string;
}

const BULLET = /^[-*•]\s+/;

export function releaseItem(line: string): ReleaseItem {
  const t = line.replace(BULLET, '').trim();
  const m = t.match(/^\*\*(.+?)\*\*\s*(.*)$/);
  const clean = (s: string) => s.replace(/\*\*|`/g, '').trim();
  return m ? { lead: clean(m[1]), text: clean(m[2]) } : { text: clean(t) };
}

/** The body of one version: intro lines, then "### heading" sections of bullets. */
export function parseReleaseBody(md: string): ReleaseBody {
  const body: ReleaseBody = { intro: '', sections: [] };
  let sec: ReleaseSection | null = null;
  const intro: string[] = [];
  for (const raw of md.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line || /^#\s|^##\s/.test(line)) continue;
    if (line.startsWith('### ')) {
      sec = { title: line.slice(4).trim(), items: [] };
      body.sections.push(sec);
    } else if (BULLET.test(line)) {
      if (!sec) {
        sec = { title: '', items: [] };
        body.sections.push(sec);
      }
      sec.items.push(releaseItem(line));
    } else if (!sec) intro.push(line.replace(/\*\*|`/g, ''));
  }
  body.intro = intro.join(' ');
  body.sections = body.sections.filter((s) => s.items.length);
  return body;
}

/** Every "## x.y.z - date" section, newest first as written. Text before the first version is ignored. */
export function parseChangelog(md: string): Release[] {
  const out: Release[] = [];
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  let cur: { version: string; date: string; lines: string[] } | null = null;
  const flush = () => cur && out.push({ version: cur.version, date: cur.date, ...parseReleaseBody(cur.lines.join('\n')) });
  for (const raw of lines) {
    const head = raw.trim().match(/^##\s+v?(\d+\.\d+\.\d+)\s*(?:[-–—]\s*(.+))?$/);
    if (head) {
      flush();
      cur = { version: head[1], date: (head[2] ?? '').trim(), lines: [] };
    } else if (cur) cur.lines.push(raw);
  }
  flush();
  return out;
}

/** What the update card shows: the Highlights section, or the first three lines. */
export function highlights(body: ReleaseBody, max = 3): ReleaseItem[] {
  const h = body.sections.find((s) => /^highlights?$/i.test(s.title));
  return (h ? h.items : body.sections.flatMap((s) => s.items)).slice(0, max);
}

/** GitHub serves release text as HTML; bring it back to the markdown shape above. */
export function releaseHtmlToMarkdown(html: string): string {
  return html
    .replace(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/gi, (_m, t) => `\n## ${t}\n`)
    .replace(/<h[3-6][^>]*>([\s\S]*?)<\/h[3-6]>/gi, (_m, t) => `\n### ${t}\n`)
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m, t) => `\n* ${t}\n`)
    .replace(/<(strong|b)>([\s\S]*?)<\/\1>/gi, (_m, _t, t) => `**${t}**`)
    .replace(/<br\s*\/?>|<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&#x27;/g, '’');
}

/** "2026-12-10" → "10 Dec 2026"; anything else as written. */
export function releaseDate(d: string) {
  const m = d.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return d;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${Number(m[3])} ${months[Number(m[2]) - 1]} ${m[1]}`;
}
