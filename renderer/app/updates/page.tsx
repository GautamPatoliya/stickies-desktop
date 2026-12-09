'use client';

import { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { api, fmtTime, useSettings, type UpdateInfo } from '@/lib/api';
import { hasNew, useUpdates } from '@/lib/updates';
import { parseChangelog, releaseDate, type Release, type ReleaseSection } from '@shared/changelog';
import { Shell } from '@/components/Shell';
import { GapDoodles } from '@/components/Doodles';
import { Highlights, MacFinish, PencilLine, stubLine, Versions } from '@/components/Update';
import { Stamp } from '@/components/Stamp';

const TILE = ['butter', 'mint', 'sky'] as const;
const TILT = [-1.4, 0.9, -0.6];

/** The line under the page title: where you are, in one sentence. */
function statusLine(u: UpdateInfo | null) {
  if (!u) return '';
  const you = `Stickies ${u.current}`;
  const when = u.checkedAt ? ` · checked at ${fmtTime(new Date(u.checkedAt))}` : '';
  switch (u.phase) {
    case 'off':
      return `${you} · development build, doesn’t check for updates`;
    case 'idle':
    case 'checking':
      return `${you} · looking for a newer version…`;
    case 'none':
      return `${you} · the newest version${when}`;
    case 'downloading':
      return `${you} · downloading ${u.next}`;
    case 'ready':
      return `${you} · ${u.next} is ready to install`;
    case 'available':
      return `${you} · ${u.next} is here`;
    case 'error':
      return `${you} · ${u.error ?? 'couldn’t check just now'}`;
  }
}

/** A newer version: its notes on the left, what to do on the right. */
function Banner({ u }: { u: UpdateInfo }) {
  const mac = !u.canInstallInPlace;
  const [finishing, setFinishing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const act = async () => {
    setSaid(null);
    if (mac) {
      await api.installUpdate();
      return setFinishing(true);
    }
    setBusy(true);
    const r = await api.installUpdate();
    if (!r?.ok) {
      setSaid(r?.error ?? 'couldn’t restart into the update.');
      setBusy(false);
    }
  };
  return (
    <section className="upd-banner" aria-label={`Stickies ${u.next}`}>
      <div className="upd-banner-main">
        <div className="upd-top">
          <span className="upd-label">new version</span>
          <Versions from={u.current} to={u.next} />
        </div>
        <h2 className="upd-title">{u.intro ?? `Stickies ${u.next} is here`}</h2>
        {!!u.notes?.length && <Highlights items={u.notes} />}
      </div>
      <div className="upd-banner-side">
        <p className="upd-stub-line">{stubLine(u)}</p>
        {u.phase === 'downloading' && <PencilLine percent={u.percent ?? 0} />}
        {said && (
          <p className="upd-said">
            {said}{' '}
            {u.setupUrl && (
              <button className="linkish" onClick={() => void api.openLink(u.setupUrl!)}>
                get the installer
              </button>
            )}
          </p>
        )}
        <div className="upd-acts">
          {u.phase === 'ready' && !mac && (
            <button className="btn p" disabled={busy} onClick={() => void act()}>
              {busy ? 'restarting…' : 'restart now'}
            </button>
          )}
          {mac && !finishing && (
            <button className="btn p" onClick={() => void act()}>
              download {u.next}
            </button>
          )}
          {mac && finishing && (
            <button className="btn p" onClick={() => void api.quitForUpdate()}>
              quit Stickies
            </button>
          )}
        </div>
        {mac && u.mac && (
          <p className="upd-alt">
            not an Apple silicon Mac?{' '}
            <button className="linkish" onClick={() => void api.openLink(u.mac!.releasesUrl)}>
              every download
            </button>
          </p>
        )}
      </div>
      {mac && finishing && (
        <div className="upd-banner-steps">
          <MacFinish u={u} />
        </div>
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
  const still = useReducedMotion();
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
      {hl && (
        <ul className="rn-hl">
          {hl.items.map((i, k) => (
            <motion.li
              key={k}
              className={`rn-tile ${TILE[k % 3]}`}
              style={{ rotate: `${TILT[k % 3]}deg` }}
              initial={still ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.05 + k * 0.06, type: 'spring', stiffness: 300, damping: 26 }}
            >
              <b>{i.lead?.replace(/\.$/, '')}</b>
              <span>{i.text}</span>
            </motion.li>
          ))}
        </ul>
      )}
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
  const checking = u?.phase === 'checking' || u?.phase === 'idle';
  const busy = checking || u?.phase === 'off' || u?.phase === 'downloading' || u?.phase === 'ready';

  return (
    <Shell view="updates">
      <main className="wall updates-wall">
        {s?.doodles && <GapDoodles scope="updates" max={3} />}
        <header>
          <div>
            <h1>updates</h1>
            <div className={`sub ${u?.phase === 'error' ? 'warn' : ''}`}>{statusLine(u)}</div>
          </div>
          <button className="btn upd-check" disabled={!u || busy} onClick={() => void api.checkUpdates()}>
            <svg viewBox="0 0 16 16" aria-hidden className={checking ? 'spin' : ''}>
              <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3" />
            </svg>
            {checking ? 'checking…' : 'check for updates'}
          </button>
        </header>
        <div className="upd-page">
          {u && hasNew(u) && <Banner u={u} />}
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
    </Shell>
  );
}
