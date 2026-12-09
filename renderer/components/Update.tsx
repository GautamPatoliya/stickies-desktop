'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { api, type UpdateInfo } from '@/lib/api';
import { fileName, hasNew, useUpdates } from '@/lib/updates';
import { Sticker } from './Stickers';
import { Stamp } from './Stamp';

/* ---------------- small pieces ---------------- */

/** A hand-drawn line that inks in as the download goes. */
export function PencilLine({ percent }: { percent: number }) {
  const still = useReducedMotion();
  const d = 'M3 9 C 40 5, 70 12, 110 8 S 180 5, 220 9 S 290 12, 330 8';
  return (
    <div className="upd-line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="download">
      <svg viewBox="0 0 334 16" preserveAspectRatio="none" aria-hidden>
        <path d={d} pathLength={100} className="upd-line-track" />
        <motion.path
          d={d}
          pathLength={100}
          className="upd-line-ink"
          strokeDasharray="100 100"
          initial={false}
          animate={{ strokeDashoffset: 100 - percent }}
          transition={still ? { duration: 0 } : { type: 'spring', stiffness: 60, damping: 18 }}
        />
      </svg>
      <span>{percent}%</span>
    </div>
  );
}

export function Versions({ from, to }: { from: string; to?: string }) {
  return (
    <span className="upd-ver">
      <span className="upd-was">{from}</span>
      <svg viewBox="0 0 30 12" aria-hidden>
        <path d="M2 7c7-2 15-2 24-1M21 2l5 4.3-5 4" />
      </svg>
      <b>{to}</b>
    </span>
  );
}

export function Highlights({ items }: { items: NonNullable<UpdateInfo['notes']> }) {
  return (
    <ul className="upd-hl">
      {items.map((n, i) => (
        <li key={i}>
          {n.lead && <b>{n.lead}</b>} {n.text}
        </li>
      ))}
    </ul>
  );
}

/** The Terminal line with a copy button that stamps when it worked. */
export function CopyCommand({ cmd }: { cmd: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2600);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <div className="upd-cmd">
      <code>{cmd}</code>
      <button
        className="btn"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(cmd);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
      >
        <span aria-live="polite">{copied ? 'copied' : 'copy'}</span>
        {copied && <Stamp size={15} angle={-10} press />}
      </button>
    </div>
  );
}

/** Mac: what to do once the download is in. Old app out, new app in, and the one line if macOS objects. */
export function MacFinish({ u, compact = false }: { u: UpdateInfo; compact?: boolean }) {
  const file = fileName(u.mac?.dmgUrl);
  return (
    <ol className={`upd-steps ${compact ? 'compact' : ''}`}>
      <li>
        <i>1</i>
        <div>
          <b>open the download</b>
          <p>
            {file ? <span className="upd-file">{file}</span> : 'the .dmg'} in your Downloads.{' '}
            <button className="linkish" onClick={() => void api.installUpdate()}>
              download again
            </button>
          </p>
        </div>
      </li>
      <li>
        <i>2</i>
        <div>
          <b>quit Stickies, then replace it</b>
          <p>
            drag Stickies onto <span className="upd-key">Applications</span> and choose <span className="upd-key">Replace</span>. Your notes stay on this Mac.
          </p>
        </div>
      </li>
      <li>
        <i>3</i>
        <div>
          <b>open the new Stickies</b>
          <p>if macOS says it can’t be opened, paste this into Terminal. copy it now, before you quit:</p>
          {u.mac && <CopyCommand cmd={u.mac.command} />}
        </div>
      </li>
    </ol>
  );
}

/** What the stub under the notes says, by state. */
export function stubLine(u: UpdateInfo) {
  if (u.phase === 'downloading') return 'downloading in the background. keep working, nothing changes until you restart.';
  if (u.phase === 'ready') return 'ready to install. restarting takes a few seconds, and your notes stay exactly where they are.';
  if (!u.canInstallInPlace) return 'takes about a minute: download it, replace the old one, open it.';
  return '';
}

/* ---------------- the popup ---------------- */

const spring = { type: 'spring', stiffness: 380, damping: 30 } as const;

/**
 * Lands on the wall when a newer version is known, once per start.
 * "later" keeps it away until Stickies starts again; the tray and the sidebar still show it.
 * It waits while the composer is open, so it never lands on something being written.
 */
export function UpdatePopup() {
  const u = useUpdates();
  const router = useRouter();
  const path = usePathname();
  const still = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<'news' | 'finish'>('news');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const want = !!u && hasNew(u) && !u.later && !path?.startsWith('/updates');

  useEffect(() => {
    if (!want) return setOpen(false);
    if (open) return;
    // let the wall settle, and never land on an open composer
    const t = setInterval(() => {
      if (!document.querySelector('.composer')) {
        setOpen(true);
        clearInterval(t);
      }
    }, 900);
    return () => clearInterval(t);
  }, [want, open]);

  const later = () => {
    setOpen(false);
    void api.updateLater();
  };
  useEffect(() => {
    if (!open) return;
    primary.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        later();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [open, step, u?.phase]);

  if (typeof document === 'undefined' || !u) return null;
  const mac = !u.canInstallInPlace;
  const finishing = mac && step === 'finish';

  const go = async () => {
    setSaid(null);
    if (mac) {
      await api.installUpdate();
      setStep('finish');
      return;
    }
    setBusy(true);
    const r = await api.installUpdate();
    if (!r?.ok) {
      setSaid(r?.error ?? 'couldn’t restart into the update.');
      setBusy(false);
    }
  };

  const swap = still
    ? {}
    : { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -6 }, transition: { duration: 0.18 } };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="upd-scrim" key="upd" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }} onClick={later}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="upd-pop-title"
            className="upd-pop"
            onClick={(e) => e.stopPropagation()}
            initial={still ? { opacity: 0 } : { opacity: 0, y: -26, rotate: -3, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, rotate: -0.8, scale: 1 }}
            exit={still ? { opacity: 0 } : { opacity: 0, y: 14, rotate: 0.6, scale: 0.98, transition: { duration: 0.18 } }}
            transition={spring}
          >
            <Sticker name="ghost-wave" size={72} rotate={8} className="upd-stk" />
            <div className="upd-sheet">
              <div className="upd-top">
                <span className="upd-label">{finishing ? 'almost there' : 'new version'}</span>
                <Versions from={u.current} to={u.next} />
              </div>
              <AnimatePresence mode="wait" initial={false}>
                {finishing ? (
                  <motion.div key="finish" {...swap}>
                    <h2 id="upd-pop-title" className="upd-title">finish installing {u.next}</h2>
                    <MacFinish u={u} compact />
                  </motion.div>
                ) : (
                  <motion.div key="news" {...swap}>
                    <h2 id="upd-pop-title" className="upd-title">{u.intro ?? `Stickies ${u.next} is here`}</h2>
                    {!!u.notes?.length && <Highlights items={u.notes} />}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <div className="upd-stub">
              {!finishing && <p className="upd-stub-line">{stubLine(u)}</p>}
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
                {finishing ? (
                  <button className="btn ghost" onClick={() => setStep('news')}>
                    back
                  </button>
                ) : u.phase !== 'downloading' ? (
                  <button className="btn ghost" onClick={later}>
                    later
                  </button>
                ) : null}
                <span className="sp" />
                {!finishing && (
                  <button
                    className="btn"
                    onClick={() => {
                      later();
                      router.push('/updates/');
                    }}
                  >
                    all notes
                  </button>
                )}
                {finishing ? (
                  <button ref={primary} className="btn p" onClick={() => void api.quitForUpdate()}>
                    quit Stickies
                  </button>
                ) : u.phase === 'ready' && !mac ? (
                  <button ref={primary} className="btn p" disabled={busy} onClick={() => void go()}>
                    {busy ? 'restarting…' : 'restart now'}
                  </button>
                ) : mac ? (
                  <button ref={primary} className="btn p" onClick={() => void go()}>
                    download {u.next}
                  </button>
                ) : (
                  <button ref={primary} className="btn" onClick={later}>
                    keep working
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
