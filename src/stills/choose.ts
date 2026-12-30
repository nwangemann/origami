// The chooser's stills: `choose-<id>-<shape>-<hand>.webp` beside this file, the finished model at
// rest on the stone, soft, two a screen shape: with room for the hint under the model (`new`) and
// without (`known`), since the eye stands nearer there. The chooser shows the one for the model asked for until its
// scene has faded in over it. `npm run shots -- --set=stills` makes them (scripts/stills.mjs),
// with the box the camera was fitted to in each (choose.json); a build stops when one is missing.
//
// The chooser's names and words leave a different part of the picture free from screen to screen
// and from visit to visit, and the model is fitted into it. So a still is not stretched over the
// page: it is laid so that what the camera is fitted to (`chooserFitPoints`) fills the same part,
// by the camera's own rule.
import type { FrameInset } from '../engine/motion/framing.ts';
import { CHOOSER } from '../design/pages.ts';
import boxes from './choose.json';

const urls = import.meta.glob<string>('./choose-*.webp', {
  eager: true,
  import: 'default',
  query: '?no-inline',
});

/** A still, and in CSS pixels as it was taken its size and the box the camera was fitted to. */
export interface ChooserStill {
  url: string;
  width: number;
  height: number;
  box: { x: number; y: number; w: number; h: number };
}

/** The still of a model for one of the screen's shapes; `known`: the hint takes no room. */
export function chooserStill(id: string, shape: string, known: boolean): ChooserStill | undefined {
  const name = `${id}-${shape}-${known ? 'known' : 'new'}`;
  const url = urls[`./choose-${name}.webp`];
  const [width, height, x, y, w, h] = (boxes as Record<string, number[] | undefined>)[name] ?? [];
  if (url === undefined || h === undefined) return undefined;
  return { url, width: width!, height: height!, box: { x: x!, y: y!, w: w!, h } };
}

/** The page's picture: its size, and what lies over its edges, CSS px. */
export interface FreePart extends FrameInset {
  width: number;
  height: number;
}

/**
 * Where the still lies on the page, CSS px, for its model to stand where the live one will: like
 * `fitView`, in the middle of the free part, as large as fits it less the camera's margin.
 */
export function layStill(
  { width, height, box }: ChooserStill,
  free: FreePart,
): { left: number; top: number; width: number; height: number } {
  const w = free.width - free.left - free.right;
  const h = free.height - free.top - free.bottom;
  const scale = Math.max(0, Math.min(w / box.w, h / box.h) / (1 + CHOOSER.fitMargin));
  return {
    left: free.left + w / 2 - (box.x + box.w / 2) * scale,
    top: free.top + h / 2 - (box.y + box.h / 2) * scale,
    width: width * scale,
    height: height * scale,
  };
}
