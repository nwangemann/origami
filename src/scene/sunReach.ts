// How far beyond its usual reach the sun's shadow map is asked to see. The map is fitted to a
// square sheet on the stone (`SUN_SHADOW`), and the light follows what is asked here (`Lights` in
// `Stage.tsx`): a view that holds paper higher (the chooser's, with a model stood on edge in the
// hand) asks for more above, and a sheet longer than a square for more all round.
import { SHEET_METERS } from '../engine/constants.ts';
import type { Model } from '../engine/types.ts';
import { heldFor } from '../state/visit.ts';
import { LIGHTS } from './view.ts';

export const sunReach = heldFor('view', () => ({ rise: 0, wide: 0 }));

/** Asks the shadow map to see `rise` meters higher than paper on the stone needs; 0 for no more. */
export function setSunRise(rise: number): void {
  sunReach.rise = rise;
}

/** Asks the shadow map to see `wide` meters farther round than a square needs; 0 for no more. */
export function setSunWide(wide: number): void {
  sunReach.wide = wide;
}

/** How much farther from its middle a model's flat sheet reaches than a square does, meters. */
export function sheetWide({ sheet }: Model): number {
  const w = Math.max(...sheet.map((p) => p[0]));
  const h = Math.max(...sheet.map((p) => p[1]));
  return Math.max(0, (Math.hypot(w, h) / 2) * SHEET_METERS - LIGHTS.shadowReach);
}
