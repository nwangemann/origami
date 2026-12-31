// The chooser: which finished model is on the stone, and what the visitor's hand is doing with it.
// The page writes here from its events and the scene reads each frame (`src/scene/ChooserScene.tsx`),
// so a drag costs no render.
import { create } from 'zustand';
import type { Model } from '../engine/types.ts';
import { requestRedraw } from './redraw.ts';
import { atEndOf, heldFor } from './visit.ts';

interface ChooserState {
  /** The models offered, in order; null while one is on its way. */
  models: readonly (Model | null)[];
  /** The model the scene's visit opened on: it stays the same while the page does. */
  opened: Model | null;
  /** The model asked for, and the one in the hand or on its way to it (-1: no paper drawn yet). */
  want: number;
  shown: number;
  /** The model to give back once the one on the stone has only been looked at (-1: none). */
  kept: number;
  /** The models whose paper is on the stage, as the scene keeps them. */
  staged: readonly number[];
  /** The visitor has turned a model before, on this device: the hint is not shown again. */
  knowsTurn: boolean;
}

/** What the chooser keeps on the device once a model has been turned. */
export const TURNED_KEY = 'origami:v1:turned';

/** Storage that is blocked reads as no. */
function turnedBefore(): boolean {
  try {
    return localStorage.getItem(TURNED_KEY) === '1';
  } catch {
    return false;
  }
}

/** The chooser as a page finds it: no paper is in yet. */
const freshChoice = (): Omit<ChooserState, 'knowsTurn'> => ({
  models: [],
  opened: null,
  want: 0,
  shown: -1,
  kept: -1,
  staged: [],
});

export const useChooser = create<ChooserState>(() => ({
  ...freshChoice(),
  knowsTurn: turnedBefore(),
}));

/** A hand that has done nothing yet. */
const freshHand = () => ({
  /** Turns asked for and not yet taken by the scene, degrees: across and down the picture. */
  spinX: 0,
  spinY: 0,
  /** A pointer is down on the picture. */
  held: false,
  /** A mouse rests over the model. */
  over: false,
  /** Asked to be put down now. */
  down: false,
  /** When the hand last did anything, ms on the page's clock. */
  at: 0,
  /** The model's box in the picture, CSS px from its top left, as last drawn. */
  box: { x: 0, y: 0, w: 0, h: 0 },
  /** How far the paper is turned from rest, degrees, as last drawn. */
  turned: 0,
  /** How far the light takes the paper to be held, 0 to 1, as last drawn. */
  light: 0,
  /** The paper asked for lies on the stone as it rests, and the eye rests on it, as last drawn. */
  rests: false,
  /** How the paper in sight is held off its own place, as last drawn (`PaperPlace`), and whose it is. */
  placeOf: null as Model | null,
  place: {
    q: [0, 0, 0, 1] as [number, number, number, number],
    center: [0, 0, 0] as [number, number, number],
    off: [0, 0, 0] as [number, number, number],
  },
});

/** The hand, as the scene's frames read it. */
export const hand = heldFor('page', freshHand);

// The chooser is left: no paper stays for the next time.
atEndOf('page', () => useChooser.setState(freshChoice()));

let remembered: string | null = null;

/** The model the chooser opens on next: the one last in sight there, or last folded. */
export function rememberChoice(id: string): void {
  remembered = id;
}

export const rememberedChoice = (): string | null => remembered;

/** The hand turns the paper by `dx`, `dy` degrees. */
export function turnPaper(dx: number, dy: number): void {
  hand.spinX += dx;
  hand.spinY += dy;
  hand.down = false;
  hand.at = performance.now();
  requestRedraw();
}

/** The visitor has turned a model on purpose: the hint has done its work, on this device for good. */
export function learnTurn(): void {
  if (useChooser.getState().knowsTurn) return;
  useChooser.setState({ knowsTurn: true });
  try {
    localStorage.setItem(TURNED_KEY, '1');
  } catch {
    // Nothing to keep: the next visit shows the hint again.
  }
}

/** A pointer takes hold of the paper, or lets it go. */
export function holdPaper(held: boolean): void {
  hand.held = held;
  hand.at = performance.now();
  requestRedraw();
}

/** Puts the paper back on the stone as it rests. */
export function putPaperDown(): void {
  hand.down = true;
  requestRedraw();
}

/** A mouse moved over the picture, at CSS px from its top left; null when it has left. */
export function pointAt(x: number | null, y: number): void {
  const b = hand.box;
  const over = x !== null && x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h;
  if (over === hand.over) return;
  hand.over = over;
  requestRedraw();
}
