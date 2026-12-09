'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import type { Note } from '@shared/types';
import { api } from '@/lib/api';
import { buildNoteImage, pictureName, type Backdrop } from '@/lib/note-image';

const spring = { type: 'spring', stiffness: 460, damping: 34 } as const;

/** A preview of the note as a picture, built from the note, with copy and save. */
export function NotePicture({ note, onClose }: { note: Note; onClose: () => void }) {
  const [backdrop, setBackdrop] = useState<Backdrop>('wall');
  const [built, setBuilt] = useState<{ blob: Blob; url: string; w: number; h: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<'copy' | 'save' | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const last = useRef<string | null>(null);

  // build again whenever the backdrop changes (or the note does, while open)
  useEffect(() => {
    let live = true;
    setFailed(false);
    buildNoteImage(note, backdrop)
      .then(async (blob) => {
        if (!live) return;
        const url = URL.createObjectURL(blob);
        const bmp = await createImageBitmap(blob);
        if (!live) return URL.revokeObjectURL(url);
        if (last.current) URL.revokeObjectURL(last.current);
        last.current = url;
        setBuilt({ blob, url, w: bmp.width, h: bmp.height });
        bmp.close();
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [note, backdrop]);
  useEffect(() => () => {
    if (last.current) URL.revokeObjectURL(last.current);
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);

  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(null), 2600);
    return () => clearTimeout(t);
  }, [said]);

  const send = async (mode: 'copy' | 'save') => {
    if (!built || busy) return;
    setBusy(mode);
    const png = new Uint8Array(await built.blob.arrayBuffer());
    const res = await api.noteImage(png, mode, pictureName(note).replace(/\.png$/, ''));
    setBusy(null);
    if (res?.ok) setSaid(mode === 'copy' ? 'copied. paste it into any chat or doc' : `saved${res.path ? ` as ${res.path.split(/[\\/]/).pop()}` : ''}`);
    else if (!res?.canceled) setSaid(mode === 'copy' ? 'couldn’t copy it. try save instead?' : 'couldn’t save it there');
  };

  return createPortal(
    <motion.div className="pic-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div className="pic-sheet" role="dialog" aria-label="note as a picture" initial={{ y: 14, scale: 0.98, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} transition={spring}>
        <header>
          <h2 className="hand">as a picture</h2>
          <button className="pic-x" aria-label="close" onClick={onClose}>
            <svg viewBox="0 0 12 12"><path d="M3 3l6 6M9 3l-6 6" /></svg>
          </button>
        </header>
        <div className={`pic-stage ${backdrop}`}>
          {built ? (
            <motion.img key={built.url} src={built.url} alt={note.text} width={built.w / 3} height={built.h / 3} initial={{ opacity: 0 }} animate={{ opacity: 1 }} draggable={false} />
          ) : (
            <span className="pic-wait hand">{failed ? 'couldn’t draw this one' : 'drawing it…'}</span>
          )}
        </div>
        <div className="pic-foot">
          <div className="seg" role="radiogroup" aria-label="background">
            {(['wall', 'clear'] as const).map((b) => (
              <button key={b} role="radio" aria-checked={backdrop === b} className={backdrop === b ? 'on' : ''} onClick={() => setBackdrop(b)}>
                {backdrop === b && <motion.i layoutId="pic-seg" transition={spring} />}
                <span>{b === 'wall' ? 'on the wall' : 'just the note'}</span>
              </button>
            ))}
          </div>
          <div className="pic-acts">
            <button className="btn" disabled={!built || !!busy} onClick={() => void send('save')}>{busy === 'save' ? 'saving…' : 'save png…'}</button>
            <button className="btn p" disabled={!built || !!busy} onClick={() => void send('copy')}>{busy === 'copy' ? 'copying…' : 'copy'}</button>
          </div>
        </div>
        <AnimatePresence>
          {said && (
            <motion.p className="pic-said" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              {said}
            </motion.p>
          )}
        </AnimatePresence>
        {built && <p className="pic-size">{built.w} × {built.h} png</p>}
      </motion.div>
    </motion.div>,
    document.body,
  );
}
