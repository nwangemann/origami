// The name in the sand (`MARK` in src/design/pages.ts), as far as the page, the camera and the
// garden share it: its picture, which the first page asks for, and where the word is to lie. The
// landing's view says so frame by frame; the ground lays the word and fades it (garden/mark.ts).
import { MARK } from '../design/pages.ts';
import picture from '../design/marks/kanji.png';
import { requestRedraw } from './redraw.ts';
import { atEndOf } from './visit.ts';

/** Where a word lies on the sand, and how it is drawn there. */
export interface NameLay {
  /** Its middle (x, z), meters, and how far its column is turned, degrees. */
  at: readonly [number, number];
  yawDeg: number;
  /** The whole picture's width, and its length along the sand, meters. */
  size: readonly [number, number];
  /** How far its middle lies from the eye's foot, meters, and how much its far end widens. */
  eye: number;
  widen: number;
}

/** The view the word belongs to: the high first one, or the crane at rest. */
export type NameView = 'first' | 'rest';

interface Wanted {
  view: NameView;
  lay: NameLay;
  /** It is simply there, without a fade: the scene is hidden, or nothing may move. */
  atOnce: boolean;
}

let wanted: Wanted | null = null;
let image: HTMLImageElement | null = null;
let ready = false;

/** The word is wanted at a place of a view; null for no word. */
export function wantName(next: Wanted | null): void {
  wanted = next;
}

atEndOf('view', () => wantName(null));

/** Read by the ground each frame. */
export const nameWanted = (): Wanted | null => wanted;

/** The word's picture once it is in; null before, and on a screen that never asks for it. */
export const namePicture = (): HTMLImageElement | null => (ready ? image : null);

/** Whether a screen `aspect` wide (width / height) has the word in the sand. */
export const hasSandName = (aspect: number): boolean => aspect > MARK.sandAbove;

function askForPicture(): void {
  if (image) return;
  const img = new Image();
  image = img;
  img.src = picture;
  img.decode().then(
    () => {
      ready = true;
      requestRedraw();
    },
    // The garden stands without the word; the next visit to the first page asks again.
    () => {
      image = null;
    },
  );
}

const askIfSand = (): void => {
  if (hasSandName(window.innerWidth / Math.max(1, window.innerHeight))) askForPicture();
};

/**
 * Asks for the picture on a screen that has open sand, now or once it is turned or resized to
 * one: an upright phone never sends for it. Returns what ends the watch.
 */
export function watchNamePicture(): () => void {
  askIfSand();
  window.addEventListener('resize', askIfSand);
  return () => window.removeEventListener('resize', askIfSand);
}
