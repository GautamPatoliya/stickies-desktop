'use client';

import { useEffect, useMemo, useState } from 'react';
import { api, fmtTime, useNow, useSettings, type UpdateInfo } from '@/lib/api';
import { hasNew, useUpdates } from '@/lib/updates';
import { parseChangelog, releaseDate, type Release, type ReleaseSection } from '@shared/changelog';
import { ScrollArea } from '@/components/ScrollArea';
import { Shell } from '@/components/Shell';
import { GapDoodles } from '@/components/Doodles';
import { NewsNotes, UpdateSheet } from '@/components/Update';
import { Stamp } from '@/components/Stamp';

const ago = (iso: string, now: Date) => {
  const m = Math.round((+now - +new Date(iso)) / 60_000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `at ${fmtTime(new Date(iso))}`;
};

/** Where you stand, on one slip: newest, looking, or couldn't look (and when it tries again). */
function Standing({ u }: { u: UpdateInfo }) {
  const now = useNow(30_000);
  const again = u.nextCheckAt ? fmtTime(new Date(u.nextCheckAt)) : null;
  const looking = u.checking || u.phase === 'checking' || u.phase === 'idle';
  const [title, line] =
    u.phase === 'off'
      ? ['a development build', 'it doesn’t look for updates.']
      : looking
        ? ['looking for a newer one…', 'takes a few seconds.']
        : u.phase === 'error'
          ? ['couldn’t look just now', `${u.error ?? 'something got in the way.'}${again ? ` it tries again by itself at ${again}.` : ''}`]
          : ['you have the newest one', `${u.checkedAt ? `checked ${ago(u.checkedAt, now)}. ` : ''}it looks again by itself${again ? ` at ${again}` : ''}.`];
  return (
    <section className={`upd-slip ${u.phase === 'error' && !looking ? 'warn' : ''}`} aria-live="polite">
      {u.phase === 'none' && !looking ? (
        <Stamp size={58} angle={-12} press />
      ) : (
        <svg viewBox="0 0 16 16" aria-hidden className={`upd-turn ${looking ? 'spin' : ''}`}>
          <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3" />
        </svg>
      )}
      <div>
        <h2 className="hand">{title}</h2>
        <p>{line}</p>
      </div>
      {u.phase !== 'off' && (
        <button className="btn" disabled={looking} onClick={() => void api.checkUpdates()}>
          {u.phase === 'error' ? 'try now' : 'check now'}
        </button>
      )}
    </section>
  );
}

function Section({ s }: { s: ReleaseSection }) {
  return (
    <section className="rn-sec">
      <h3>{s.title}</h3>
      <ul>
        {s.items.map((i, k) => (
          <li key={k}>
            {i.lead && <b>{i.lead}</b>} {i.text}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One version's notes, laid out to be read: intro, highlights as notes on the wall, then everything else. */
function ReleaseNotes({ r, mine }: { r: Release; mine: boolean }) {
  const hl = r.sections.find((s) => /^highlights?$/i.test(s.title));
  const know = r.sections.find((s) => /^good to know$/i.test(s.title));
  const rest = r.sections.filter((s) => s !== hl && s !== know);
  return (
    <article className="rn">
      <header className="rn-head">
        <h2>
          <span>Stickies</span> {r.version}
        </h2>
        {r.date && <span className="rn-date">{releaseDate(r.date)}</span>}
        {mine && (
          <span className="rn-mine">
            <Stamp size={17} angle={-8} /> installed
          </span>
        )}
      </header>
      {r.intro && <p className="rn-intro">{r.intro}</p>}
      {hl && <NewsNotes items={hl.items} />}
      <div className="rn-grid">
        {rest.map((s) => (
          <Section key={s.title} s={s} />
        ))}
      </div>
      {know && (
        <aside className="rn-know">
          <h3>{know.title.toLowerCase()}</h3>
          <ul>
            {know.items.map((i, k) => (
              <li key={k}>
                {i.lead && <b>{i.lead}</b>} {i.text}
              </li>
            ))}
          </ul>
        </aside>
      )}
    </article>
  );
}

/** Older versions fold away: the heading and intro, open to read. */
function Earlier({ r }: { r: Release }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`rn-old ${open ? 'open' : ''}`}>
      <button className="rn-old-head" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <b>{r.version}</b>
        <span className="rn-date">{releaseDate(r.date)}</span>
        <span className="rn-old-intro">{r.intro}</span>
        <svg viewBox="0 0 12 12" aria-hidden>
          <path d="M3 4.5l3 3 3-3" />
        </svg>
      </button>
      {open && (
        <div className="rn-grid">
          {r.sections.map((s) => (
            <Section key={s.title} s={s} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function UpdatesPage() {
  const s = useSettings();
  const u = useUpdates();
  const [log, setLog] = useState('');
  useEffect(() => {
    void api.changelog().then((t) => setLog(t ?? ''));
  }, []);
  const releases = useMemo(() => parseChangelog(log), [log]);
  const [latest, ...older] = releases;

  return (
    <Shell view="updates">
      <ScrollArea className="wall-scroll">
      <main className="wall updates-wall">
        {s?.doodles && <GapDoodles scope="updates" max={3} />}
        <header>
          <div>
            <h1>updates</h1>
            <div className="sub">{u ? `you’re on Stickies ${u.current}` : ''}</div>
          </div>
        </header>
        <div className="upd-page">
          {u && (hasNew(u) ? <section className="upd-inline" aria-label={`Stickies ${u.next}`}><UpdateSheet u={u} /></section> : <Standing u={u} />)}
          {latest ? <ReleaseNotes r={latest} mine={latest.version === u?.current} /> : <p className="rn-empty">no release notes in this copy of Stickies.</p>}
          {older.length > 0 && (
            <section className="rn-earlier">
              <h3>earlier versions</h3>
              {older.map((r) => (
                <Earlier key={r.version} r={r} />
              ))}
            </section>
          )}
        </div>
      </main>
      </ScrollArea>
    </Shell>
  );
}
