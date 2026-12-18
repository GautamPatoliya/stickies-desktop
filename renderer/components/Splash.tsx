'use client';

import { useEffect, useLayoutEffect, useState } from 'react';
import { Sticker } from './Stickers';

/** Once per start (also read in app/layout.tsx): the flag lives as long as the window does. */
const SPLASH_KEY = 'stickies.splash';
let shown = false;
const useFirst = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * A note lands, gets its name written on it, and lifts away to show the wall.
 * It is plain HTML and CSS in the first page Electron loads, so it's on screen before any script has run.
 * Any click or key skips it.
 */
export function Splash() {
  const [on, setOn] = useState(!shown);
  useFirst(() => {
    if (!on) return;
    let seen = false;
    try {
      seen = sessionStorage.getItem(SPLASH_KEY) === '1';
      sessionStorage.setItem(SPLASH_KEY, '1');
    } catch {
      // storage off: it simply plays
    }
    // development mounts everything twice: the second mount must not count as "seen"
    if (seen && !shown) {
      shown = true;
      setOn(false);
      return;
    }
    shown = true;
    const off = () => setOn(false);
    const t = window.setTimeout(off, 2150);
    window.addEventListener('pointerdown', off);
    window.addEventListener('keydown', off);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('pointerdown', off);
      window.removeEventListener('keydown', off);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!on) return null;
  return (
    <div className="splash" aria-hidden>
      <div className="sp-note">
        <i className="sp-tape" />
        <span className="sp-word hand">stickies</span>
        <svg className="sp-line" viewBox="0 0 150 12">
          <path d="M3 7c24-5 46 3 70 0s48-4 74-1" pathLength={1} />
        </svg>
        <Sticker name="ghost-wave" size={92} rotate={8} className="sp-ghost" />
      </div>
    </div>
  );
}
