'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { api, type UpdateInfo } from '@/lib/api';
import { fileName, hasNew, useUpdates } from '@/lib/updates';
import { highlights, parseChangelog, type Release } from '@shared/changelog';
import { isOffer } from '@shared/update-rules';
import type { NoteLook } from '@shared/types';
import { Paper } from './Paper';
import { Sticker } from './Stickers';
import { ScrollArea } from './ScrollArea';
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

const TILE = ['butter', 'mint', 'sky'] as const;
const TILT = [-1.8, 1.2, -0.8];

/** The highlights, as little notes stuck on one after another. */
export function NewsNotes({ items, className = '' }: { items: { lead?: string; text: string }[]; className?: string }) {
  const still = useReducedMotion();
  return (
    <ul className={`rn-hl n${Math.min(3, items.length)} ${className}`}>
      {items.slice(0, 3).map((i, k) => (
        <motion.li
          key={k}
          className={`rn-tile ${TILE[k % 3]}`}
          initial={still ? { rotate: TILT[k % 3] } : { opacity: 0, y: -16, rotate: TILT[k % 3] * 4 }}
          animate={{ opacity: 1, y: 0, rotate: TILT[k % 3] }}
          transition={{ delay: 0.16 + k * 0.09, type: 'spring', stiffness: 320, damping: 20 }}
        >
          {i.lead && <b>{i.lead.replace(/\.$/, '')}</b>}
          <span>{i.text}</span>
        </motion.li>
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
function MacFinish({ u }: { u: UpdateInfo }) {
  const file = fileName(u.mac?.dmgUrl);
  return (
    <ol className="upd-steps">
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

/** One sentence on what happens next, by state. */
function nextLine(u: UpdateInfo) {
  if (u.phase === 'downloading') return 'downloading while you work. it will tell you when it’s ready.';
  if (u.phase === 'ready') return 'already downloaded. restarting takes a few seconds, and your notes stay where they are.';
  if (u.canInstallInPlace) return 'it couldn’t download by itself. get the installer and run it over this one; your notes stay.';
  return 'takes about a minute: download it, replace the old one, open it. your notes stay.';
}

/**
 * A newer version: what's in it and the one thing to do about it.
 * The popup and the updates screen show the same sheet, so it reads the same wherever it's met.
 */
export function UpdateSheet({ u, titleId, onLater, onAll, primary }: { u: UpdateInfo; titleId?: string; onLater?: () => void; onAll?: () => void; primary?: RefObject<HTMLButtonElement | null> }) {
  const still = useReducedMotion();
  const [finishing, setFinishing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const mac = !u.canInstallInPlace;

  const act = async () => {
    setSaid(null);
    const restarting = u.phase === 'ready';
    if (restarting) setBusy(true);
    const r = await api.installUpdate();
    if (!r?.ok) {
      setSaid(r?.error ?? 'that didn’t work.');
      setBusy(false);
    } else if (mac) setFinishing(true);
  };
  const swap = still
    ? {}
    : { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -8 }, transition: { duration: 0.18 } };

  return (
    <>
      <ScrollArea className="upd-scroll" cap>
        <div className="upd-sheet">
          <AnimatePresence mode="wait" initial={false}>
            {finishing ? (
              <motion.div key="finish" {...swap}>
                <h2 id={titleId} className="upd-title">three small steps</h2>
                <MacFinish u={u} />
              </motion.div>
            ) : (
              <motion.div key="news" {...swap}>
                <p className="upd-have">you have {u.current}</p>
                <h2 id={titleId} className="upd-title">Stickies {u.next} is here</h2>
                {u.intro && <p className="upd-intro">{u.intro}</p>}
                {!!u.notes?.length && <NewsNotes items={u.notes} className="small" />}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </ScrollArea>
      <div className="upd-foot">
        {!finishing && <p className="upd-next">{nextLine(u)}</p>}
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
            <>
              <button ref={primary} className="btn p" onClick={() => void api.quitForUpdate()}>
                quit Stickies
              </button>
              <button className="btn ghost" onClick={() => setFinishing(false)}>
                back
              </button>
            </>
          ) : (
            <>
              {u.phase !== 'downloading' && (
                <button ref={primary} className="btn p" disabled={busy} onClick={() => void act()}>
                  {u.phase === 'ready' ? (busy ? 'restarting…' : 'restart now') : mac ? `download ${u.next}` : 'get the installer'}
                </button>
              )}
              {onLater && (
                <button className="btn ghost" onClick={onLater}>
                  {u.phase === 'downloading' ? 'close' : 'tomorrow'}
                </button>
              )}
              {onAll && (
                <button className="linkish upd-all" onClick={onAll}>
                  all release notes
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}

/** The first start after an update, when it installed itself: what changed, once. */
function Welcome({ u, onClose, onAll, primary }: { u: UpdateInfo; onClose: () => void; onAll: () => void; primary: RefObject<HTMLButtonElement | null> }) {
  const [r, setR] = useState<Release | null>(null);
  useEffect(() => {
    void api.changelog().then((t) => setR(parseChangelog(t ?? '').find((x) => x.version === u.current) ?? null));
  }, [u.current]);
  return (
    <>
      <ScrollArea className="upd-scroll" cap>
        <div className="upd-sheet">
          <p className="upd-have">updated from {u.updatedFrom}</p>
          <h2 id="upd-pop-title" className="upd-title">you’re on Stickies {u.current}</h2>
          {r?.intro && <p className="upd-intro">{r.intro}</p>}
          {r && <NewsNotes items={highlights(r)} className="small" />}
        </div>
      </ScrollArea>
      <div className="upd-foot">
        <div className="upd-acts">
          <button ref={primary} className="btn p" onClick={onClose}>
            got it
          </button>
          <button className="btn ghost" onClick={onAll}>
            everything new
          </button>
        </div>
      </div>
    </>
  );
}

/* ---------------- the popup ---------------- */

const spring = { type: 'spring', stiffness: 300, damping: 24 } as const;

/**
 * Lands on the wall when there's a newer version to act on, and once after an update.
 * "tomorrow" keeps it away until the next morning; the tray and the sidebar still show it.
 * It waits while the composer is open, so it never lands on something being written.
 */
export function UpdatePopup() {
  const u = useUpdates();
  const router = useRouter();
  const path = usePathname();
  const still = useReducedMotion();
  const [open, setOpen] = useState<'offer' | 'welcome' | null>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const away = !!path?.startsWith('/updates');
  const want = !u || away ? null : isOffer(u) ? 'offer' : u.updatedFrom && !hasNew(u) ? 'welcome' : null;
  // once open it stays through a re-check or a new download, until it's answered
  const keep = !!u && !away && (open === 'offer' ? hasNew(u) && !u.later : open === 'welcome' ? !!u.updatedFrom : false);

  useEffect(() => {
    if (open) {
      if (!keep) setOpen(null);
      return;
    }
    if (!want) return;
    // let the wall settle, and never land on an open composer
    const t = setInterval(() => {
      if (document.querySelector('.composer, .splash')) return;
      setOpen(want);
      clearInterval(t);
    }, 900);
    return () => clearInterval(t);
  }, [want, open, keep]);

  const close = () => {
    const was = open;
    setOpen(null);
    void (was === 'welcome' ? api.updateWelcomed() : api.updateLater());
  };
  const all = () => {
    // they're reading about it: no second popup when they come back to the wall
    void (open === 'welcome' ? api.updateWelcomed() : api.updateLater());
    setOpen(null);
    router.push('/updates/');
  };
  useEffect(() => {
    if (!open) return;
    primary.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [open, u?.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  if (typeof document === 'undefined' || !u) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="upd-scrim" key="upd" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="upd-pop-title"
            className="upd-pop"
            initial={still ? { opacity: 0 } : { opacity: 0, y: -60, rotate: -4 }}
            animate={{ opacity: 1, y: 0, rotate: -0.5 }}
            exit={still ? { opacity: 0 } : { opacity: 0, y: 30, rotate: 1.5, transition: { duration: 0.2 } }}
            transition={spring}
          >
            <Sticker name="ghost-wave" size={84} rotate={8} className="upd-stk" />
            {open === 'welcome' ? <Welcome u={u} onClose={close} onAll={all} primary={primary} /> : <UpdateSheet u={u} titleId="upd-pop-title" onLater={close} onAll={all} primary={primary} />}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* ---------------- on the desktop ---------------- */

const DESK_LOOK: NoteLook = { tilt: -1.5, tapeX: 46, tapeW: 70, tapeAngle: -3, tearSeed: 23, hold: 'tape', pinColor: '#d2553f' };

/** Stickies mostly runs with no window open, so a new version lands where its notes do. */
export function UpdateDeskNote({ u, side, onHover }: { u: UpdateInfo; side: 'left' | 'right'; onHover: (v: boolean) => void }) {
  const still = useReducedMotion();
  const out = side === 'right' ? 1 : -1;
  return (
    <motion.div
      className="pop upd-desk"
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      initial={still ? { opacity: 0 } : { y: -180, rotate: 9 * out, opacity: 0 }}
      animate={{ y: 0, rotate: -1.2 * out, opacity: 1 }}
      exit={still ? { opacity: 0 } : { x: 320 * out, rotate: 12 * out, opacity: 0, transition: { duration: 0.3 } }}
      transition={{ type: 'spring', stiffness: 170, damping: 17 }}
    >
      <Paper paper="sticky" color="butter" look={DESK_LOOK} tilt={false} sticker="ghost" stickerSize={64}>
        <h3 className="hand sz-l">Stickies {u.next} is here</h3>
        <p>{u.phase === 'ready' ? 'downloaded and ready when you are.' : u.intro ?? 'a new version is ready to download.'}</p>
        <div className="row">
          <button onClick={() => void api.updateLater()}>tomorrow</button>
          <button className="p" onClick={() => void api.showUpdate()}>
            see what’s new
          </button>
        </div>
      </Paper>
    </motion.div>
  );
}
