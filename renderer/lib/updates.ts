'use client';

import { useEffect, useState } from 'react';
import { api, type UpdateInfo } from '@/lib/api';

/** The updater's state, live. */
export function useUpdates(): UpdateInfo | null {
  const [u, setU] = useState<UpdateInfo | null>(null);
  useEffect(() => {
    let live = true;
    void api.updateState().then((s) => live && setU(s));
    const off = api.on('updates:state', (s) => setU(s as UpdateInfo));
    return () => {
      live = false;
      off();
    };
  }, []);
  return u;
}

/** A newer version is known: downloading, ready, or (Mac) waiting to be downloaded. */
export const hasNew = (u: UpdateInfo | null) => !!u?.next && (u.phase === 'available' || u.phase === 'downloading' || u.phase === 'ready');

/** "Stickies-1.1.0-arm64.dmg" from the download link. */
export const fileName = (url?: string) => (url ? decodeURIComponent(url.split('/').pop() ?? '') : '');
