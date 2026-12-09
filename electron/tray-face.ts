import fs from 'node:fs';
import path from 'node:path';
import { nativeImage, systemPreferences, type NativeImage, type Tray } from 'electron';

/**
 * The little ghost in the menu bar / tray.
 *
 * It has a resting face that follows the app: awake, asleep while notes are held
 * (presenting, Focus, quiet hours, paused), and a dot when notes are waiting on the
 * desk. On real events it moves for a moment and settles: a hop when a note lands,
 * a wink when you stick a new one, and a blink now and then so it feels alive.
 * Never a constant loop, and none of it when the system asks for reduced motion.
 *
 * Frames are drawn by scripts/generate-icons.mjs into electron/assets/tray.
 */

type Face = 'idle' | 'sleep' | 'due' | 'sleep-due' | 'wink' | 'blink' | `hop${1 | 2 | 3 | 4 | 5 | 6}`;

const HOP: Face[] = ['hop1', 'hop2', 'hop3', 'hop4', 'hop5', 'hop6'];
const FRAME_MS = 70;

export class TrayFace {
  private cache = new Map<Face, NativeImage>();
  private base: Face = 'idle';
  private shown: Face | null = null;
  private playing: ReturnType<typeof setTimeout> | null = null;
  private blinker: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private tray: Tray,
    private dir: string,
  ) {
    this.show('idle');
    this.scheduleBlink();
  }

  static image(dir: string, face: Face = 'idle'): NativeImage {
    if (process.platform === 'darwin') {
      // "<name>Template.png" + "@2x": macOS picks the scale and tints it for the menu bar
      const img = nativeImage.createFromPath(path.join(dir, `${face}Template.png`));
      img.setTemplateImage(true);
      return img;
    }
    // Windows / Linux: one image holding every DPI the tray may ask for
    const img = nativeImage.createEmpty();
    for (const [size, scaleFactor] of [[16, 1], [20, 1.25], [24, 1.5], [32, 2]] as const) {
      const file = path.join(dir, `${face}-${size}.png`);
      if (fs.existsSync(file)) img.addRepresentation({ scaleFactor, buffer: fs.readFileSync(file) });
    }
    return img;
  }

  /** The resting face, from what the app is doing right now. */
  setState({ asleep, due }: { asleep: boolean; due: boolean }) {
    this.base = asleep ? (due ? 'sleep-due' : 'sleep') : due ? 'due' : 'idle';
    if (!this.playing) this.show(this.base);
  }

  /** A note just landed on the desk. */
  landed() {
    if (this.base.startsWith('sleep')) return; // held notes arrive quietly
    this.play(HOP);
  }

  /** A new note was stuck. */
  stuck() {
    this.play(['wink'], 520);
  }

  dispose() {
    if (this.playing) clearTimeout(this.playing);
    if (this.blinker) clearTimeout(this.blinker);
  }

  private reducedMotion(): boolean {
    try {
      return systemPreferences.getAnimationSettings().prefersReducedMotion;
    } catch {
      return false;
    }
  }

  private play(frames: Face[], hold = FRAME_MS) {
    if (this.reducedMotion()) return;
    if (this.playing) clearTimeout(this.playing);
    let i = 0;
    const next = () => {
      if (i < frames.length) {
        this.show(frames[i++]);
        this.playing = setTimeout(next, frames.length === 1 ? hold : FRAME_MS);
      } else {
        this.playing = null;
        this.show(this.base);
      }
    };
    next();
  }

  private scheduleBlink() {
    // every 40–90 s, only while awake and not mid-animation
    this.blinker = setTimeout(() => {
      if (!this.playing && !this.base.startsWith('sleep')) this.play(['blink'], 140);
      this.scheduleBlink();
    }, 40_000 + Math.random() * 50_000);
  }

  private show(face: Face) {
    if (this.shown === face || this.tray.isDestroyed()) return;
    let img = this.cache.get(face);
    if (!img) {
      img = TrayFace.image(this.dir, face);
      this.cache.set(face, img);
    }
    this.tray.setImage(img);
    this.shown = face;
  }
}
