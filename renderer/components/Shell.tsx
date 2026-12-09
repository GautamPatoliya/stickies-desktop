'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';

export type View = 'wall' | 'repeat' | 'crumpled' | 'settings';

const I = {
  wall: (
    <svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="1" /><rect x="13" y="3" width="8" height="8" rx="1" /><rect x="3" y="13" width="8" height="8" rx="1" /><rect x="13" y="13" width="8" height="8" rx="1" /></svg>
  ),
  repeat: <svg viewBox="0 0 24 24"><path d="M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z" /></svg>,
  crumpled: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" /><path d="M8 10l3 2-2 3m5-6l2 4" /></svg>,
  settings: (
    <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" /><path d="M12 2v3m0 14v3M4.2 4.2l2.1 2.1m11.4 11.4l2.1 2.1M2 12h3m14 0h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></svg>
  ),
};

export function useMacClass() {
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(typeof window !== 'undefined' && window.stickies?.platform === 'darwin'), []);
  return mac ? 'mac' : '';
}

/** Each wall view has its own address, so the rail works from any screen (settings included). */
export const VIEW_HASH: Record<Exclude<View, 'settings'>, string> = { wall: '', repeat: '#habits', crumpled: '#crumpled' };

export function viewFromHash(hash: string): Exclude<View, 'settings'> {
  if (hash === '#habits') return 'repeat';
  if (hash === '#crumpled') return 'crumpled';
  return 'wall';
}

export function Shell({ view, onView, children }: { view: View; onView?: (v: View) => void; children: ReactNode }) {
  const mac = useMacClass();
  const item = (v: Exclude<View, 'settings'>, label: string) =>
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
        <div className="logo hand">s</div>
        <div className="nodrag" style={{ display: 'contents' }}>
          {item('wall', 'Wall')}
          {item('repeat', 'Habits')}
          {item('crumpled', 'Crumpled')}
        </div>
        <div className="sp" />
        <Link href="/settings/" className={`rail-btn nodrag${view === 'settings' ? ' on' : ''}`} data-t="Settings" aria-label="Settings">
          {I.settings}
        </Link>
      </nav>
      {children}
    </div>
  );
}
