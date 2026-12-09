'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

const spring = { type: 'spring', stiffness: 260, damping: 28, mass: 0.9 } as const;

/**
 * Notes packed by their real height into as many columns as the width allows.
 * Reading order stays left to right (each note goes to the shortest column), a note can ask
 * for two columns, and everything glides to its new place when the window, a note's size
 * or the list changes.
 */
export function Masonry<T extends { id: string }>({
  items,
  render,
  span,
  min = 210,
  gap = 22,
  rowGap = 30,
}: {
  items: T[];
  render: (item: T) => ReactNode;
  span?: (item: T) => 1 | 2;
  min?: number;
  gap?: number;
  rowGap?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const observers = useRef(new Map<string, ResizeObserver>());

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => () => observers.current.forEach((o) => o.disconnect()), []);

  // one stable ref callback per note, so a re-render doesn't re-attach observers
  const refs = useRef(new Map<string, (el: HTMLDivElement | null) => void>());
  const attach = useCallback(
    (id: string) => (el: HTMLDivElement | null) => {
      observers.current.get(id)?.disconnect();
      observers.current.delete(id);
      if (!el) return;
      const ro = new ResizeObserver(() => {
        const h = el.offsetHeight;
        setHeights((m) => (m[id] === h ? m : { ...m, [id]: h }));
      });
      ro.observe(el);
      observers.current.set(id, ro);
    },
    [],
  );
  const measure = (id: string) => {
    let r = refs.current.get(id);
    if (!r) refs.current.set(id, (r = attach(id)));
    return r;
  };

  const cols = Math.max(1, Math.floor((width + gap) / (min + gap)));
  const colW = width ? (width - gap * (cols - 1)) / cols : min;
  const colH = new Array(cols).fill(0);
  const placed = items.map((item) => {
    const h = heights[item.id] ?? 170;
    const s = cols >= 3 && span?.(item) === 2 ? 2 : 1;
    let c = 0;
    if (s === 1) {
      for (let i = 1; i < cols; i++) if (colH[i] < colH[c] - 1) c = i;
    } else {
      let best = Infinity;
      for (let i = 0; i < cols - 1; i++) {
        const top = Math.max(colH[i], colH[i + 1]);
        if (top < best - 1) {
          best = top;
          c = i;
        }
      }
    }
    const y = Math.max(...colH.slice(c, c + s));
    for (let i = c; i < c + s; i++) colH[i] = y + h + rowGap;
    return { item, x: c * (colW + gap), y, w: colW * s + gap * (s - 1) };
  });
  const height = Math.max(0, ...colH) - (items.length ? rowGap : 0);

  return (
    <motion.div ref={box} className="masonry" animate={{ height }} transition={spring}>
      <AnimatePresence>
        {width > 0 &&
          placed.map(({ item, x, y, w }) => (
            <motion.div
              key={item.id}
              className="masonry-cell"
              style={{ width: w }}
              initial={{ opacity: 0, x, y: y - 30, rotate: -6, scale: 0.9 }}
              animate={{ opacity: 1, x, y, rotate: 0, scale: 1, width: w }}
              exit={{ opacity: 0, scale: 0.2, rotate: 140, transition: { duration: 0.45, ease: 'easeIn' } }}
              transition={spring}
            >
              <div ref={measure(item.id)}>{render(item)}</div>
            </motion.div>
          ))}
      </AnimatePresence>
    </motion.div>
  );
}
