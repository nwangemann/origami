// Whether the sun's shadow map holds a model's paper. The map sees what lies in `sunShadow`
// (src/scene/view.ts) and no more: paper outside it casts no shadow, cut off along a straight line,
// with no error on the page. The paper's places are the corners that the bake writes for the
// cameras (`framing.ts`), which are those of the convex hull, so the paper reaches no farther in any
// direction at the moments they were sampled at.
//
// The map is widened for a long sheet as the page does it (`sheetWide`). The bake asks this of
// every model it writes, and `npm run guard` of every model there is: the light's numbers are in no
// digest of the bake, so a change of the light alone is caught there.
import { decodeCorners, type BakedFraming } from '../src/engine/motion/framingSets.ts';
import type { Model } from '../src/engine/types.ts';
import { SLAB } from '../src/scene/garden/numbers.ts';
import { sheetWide } from '../src/scene/sunReach.ts';
import { LIGHTS, SUN_OFFSET, sunShadow } from '../src/scene/view.ts';

type V3 = readonly [number, number, number];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The sun's view: toward the sun, across its picture to the right, and up it. */
const [ox, oy, oz] = SUN_OFFSET;
const distance = Math.hypot(ox, oy, oz);
const TOWARD: V3 = [ox / distance, oy / distance, oz / distance];
const flat = Math.hypot(TOWARD[0], TOWARD[2]);
const RIGHT: V3 = [TOWARD[2] / flat, 0, -TOWARD[0] / flat];
const UP: V3 = [TOWARD[1] * RIGHT[2], flat, -TOWARD[1] * RIGHT[0]];

/** The least room the map leaves round the paper, meters, and where; under 0 it is cut there. */
export interface SunRoom {
  room: number;
  side: string;
  where: string;
}

export function sunRoom(model: Model, { rest, motion }: BakedFraming): SunRoom {
  const seen = sunShadow(LIGHTS.shadowReach + sheetWide(model));
  let least: SunRoom = { room: Infinity, side: '', where: '' };
  const look = (text: string, where: string): void => {
    const { points } = decodeCorners(text);
    for (let i = 0; i < points.length; i += 3) {
      const p: V3 = [points[i]!, points[i + 1]!, points[i + 2]!];
      const across = dot(p, RIGHT);
      const up = dot(p, UP);
      const depth = distance - dot(p, TOWARD);
      // The farthest thing that must be seen is the paper's shadow on the sand at the slab's foot.
      const sand = depth + (p[1] + SLAB.height) / TOWARD[1];
      for (const [side, room] of [
        ['left', across - seen.left],
        ['right', seen.right - across],
        ['bottom', up - seen.bottom],
        ['top', seen.top - up],
        ['near', depth - seen.near],
        ['far', seen.far - sand],
      ] as const) {
        if (room < least.room) least = { room, side, where };
      }
    }
  };
  rest.forEach((text, k) => look(text, k === 0 ? 'the flat sheet' : `the state after step ${k}`));
  motion.forEach((text, j) => look(text, `step ${j + 1}`));
  return least;
}

/** What is wrong with a model's reach, or null when the map holds all of it. */
export function sunFault(model: Model, framing: BakedFraming): string | null {
  const { room, side, where } = sunRoom(model, framing);
  return room >= 0
    ? null
    : `the paper leaves the sun's shadow map (SUN_SHADOW, src/scene/view.ts) by ` +
        `${(-room * 1000).toFixed(1)} mm at its ${side} side in ${where}: its shadow is cut there`;
}
