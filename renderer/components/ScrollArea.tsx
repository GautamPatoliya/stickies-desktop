'use client';

import * as RSA from '@radix-ui/react-scroll-area';
import type { ReactNode, Ref } from 'react';

/**
 * Anything that scrolls, scrolls in here: our own bar over the content, the same on Windows and Mac.
 * `cap`: grows with its content up to the max-height its class sets, then scrolls.
 */
export function ScrollArea({ children, className = '', cap = false, viewportRef }: { children: ReactNode; className?: string; cap?: boolean; viewportRef?: Ref<HTMLDivElement> }) {
  return (
    <RSA.Root type="auto" className={`sa ${cap ? 'sa-cap' : ''} ${className}`}>
      <RSA.Viewport ref={viewportRef} className="sa-view">
        {children}
      </RSA.Viewport>
      <RSA.Scrollbar orientation="vertical" className="sa-bar">
        <RSA.Thumb className="sa-thumb" />
      </RSA.Scrollbar>
    </RSA.Root>
  );
}
