'use client';

import { Sticker } from './Stickers';
import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { UpdatePopup } from './Update';
import { hasNew, useUpdates } from '@/lib/updates';

export type View = 'wall' | 'repeat' | 'crumpled' | 'settings' | 'updates';

const I = {
  wall: (
    <svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="1" /><rect x="13" y="3" width="8" height="8" rx="1" /><rect x="3" y="13" width="8" height="8" rx="1" /><rect x="13" y="13" width="8" height="8" rx="1" /></svg>
  ),
  repeat: <svg viewBox="0 0 24 24"><path d="M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z" /></svg>,
  crumpled: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" /><path d="M8 10l3 2-2 3m5-6l2 4" /></svg>,
  updates: (
    <svg viewBox="0 0 24 24"><path d="M12 4v10m-4-4 4 4 4-4" /><path d="M5 16v2.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V16" /></svg>
  ),
  settings: (
    <svg viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  ),
};

export function useMacClass() {
  const [mac, setMac] = useState(false);
  const [fs, setFs] = useState(false);
  useEffect(() => {
    setMac(typeof window !== 'undefined' && window.stickies?.platform === 'darwin');
    return window.stickies?.on?.('window:fullscreen', (v) => setFs(!!v));
  }, []);
  return `${mac ? 'mac' : ''} ${fs ? 'fullscreen' : ''}`;
}

/** Each wall view has its own address, so the rail works from any screen (settings included). */
export const VIEW_HASH: Record<Exclude<View, 'settings' | 'updates'>, string> = { wall: '', repeat: '#habits', crumpled: '#crumpled' };

export function viewFromHash(hash: string): Exclude<View, 'settings' | 'updates'> {
  if (hash === '#habits') return 'repeat';
  if (hash === '#crumpled') return 'crumpled';
  return 'wall';
}

export function Shell({ view, onView, children }: { view: View; onView?: (v: View) => void; children: ReactNode }) {
  const mac = useMacClass();
  const upd = useUpdates();
  const fresh = hasNew(upd);
  const item = (v: Exclude<View, 'settings' | 'updates'>, label: string) =>
    onView ? (
      <button className={view === v ? 'on' : ''} data-t={label} onClick={() => onView(v)} aria-label={label}>
        {I[v]}
      </button>
    ) : (
      <Link href={`/${VIEW_HASH[v]}`} className={`rail-btn${view === v ? ' on' : ''}`} data-t={label} aria-label={label}>
        {I[v]}
      </Link>
    );
  return (
    <div className={`app ${mac}`}>
      <nav className="rail drag">
        <Link href="/" className="logo" aria-label="Stickies home"><Sticker name="ghost" size={52} rotate={-6} /></Link>
        {item('wall', 'Wall')}
        {item('repeat', 'Habits')}
        {item('crumpled', 'Crumpled')}
        <div className="sp" />
        <Link
          href="/updates/"
          className={`rail-btn nodrag${view === 'updates' ? ' on' : ''}`}
          data-t={fresh ? `Stickies ${upd?.next} is here` : 'Updates'}
          aria-label={fresh ? `Updates, ${upd?.next} is here` : 'Updates'}
        >
          {I.updates}
          {fresh && <i className="rail-dot" aria-hidden />}
        </Link>
        <Link href="/settings/" className={`rail-btn nodrag${view === 'settings' ? ' on' : ''}`} data-t="Settings" aria-label="Settings">
          {I.settings}
        </Link>
      </nav>
      {children}
      <UpdatePopup />
    </div>
  );
}
