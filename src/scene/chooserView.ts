// The chooser's view of a model: from the side its last step ends on, and from so far off that the
// paper lies whole and with air round it in what the chooser's names and words leave free of the
// picture, and stays in the picture however it is turned, all but the last of its longest tips. The
// eye therefore never has to move for a turn, and the paper keeps one size. Pure, so that a way
// into or out of the chooser can start or end exactly where the chooser rests.
import { CAMERA_MARGIN } from '../engine/constants.ts';
import {
  fitView,
  restPoints,
  type CameraPose,
  type FrameInset,
  type FramingPoints,
} from '../engine/motion/framing.ts';
import type { Model } from '../engine/types.ts';
import type { StageSize } from './cornerBox.ts';
import { finishAngles } from './finishView.ts';
import { CHOOSER } from '../design/pages.ts';

/** The finished paper's corners, as the chooser fits and turns them. */
export const chooserPoints = (model: Model): FramingPoints => restPoints(model, model.steps.length);

/** A ball that holds the finished paper: turned about its middle, the paper never leaves it. */
export interface TurnBall {
  center: [number, number, number];
  radius: number;
}

const balls = new WeakMap<Model, TurnBall>();

/** The smallest such ball, all but: its middle is walked toward the farthest corner (Bădoiu, Clarkson). */
export function turnBall(model: Model): TurnBall {
  const known = balls.get(model);
  if (known) return known;
  const { points: p, min, max } = chooserPoints(model);
  const c: [number, number, number] = [
    (min[0] + max[0]) / 2,
    (min[1] + max[1]) / 2,
    (min[2] + max[2]) / 2,
  ];
  let radius = 0;
  for (let k = 1; k <= CHOOSER.ballSteps; k++) {
    let far = 0;
    radius = 0;
    for (let i = 0; i < p.length; i += 3) {
      const d = Math.hypot(p[i]! - c[0], p[i + 1]! - c[1], p[i + 2]! - c[2]);
      if (d > radius) {
        radius = d;
        far = i;
      }
    }
    // The last look only measures, so the radius is that of the middle it is given with.
    if (k === CHOOSER.ballSteps) break;
    for (let a = 0; a < 3; a++) c[a]! += (p[far + a]! - c[a]!) / (k + 1);
  }
  const ball = { center: c, radius };
  balls.set(model, ball);
  return ball;
}

/**
 * What the camera is fitted to: points spread evenly over `CHOOSER.fitShare` of the ball, and the
 * paper as it rests, drawn out from the ball's middle so that it keeps the air of every other view.
 */
export function chooserFitPoints(model: Model): FramingPoints {
  const rest = chooserPoints(model);
  const { center, radius } = turnBall(model);
  const n = CHOOSER.ballPoints;
  const points = new Float64Array(n * 3 + rest.points.length);
  const r = radius * CHOOSER.fitShare;
  const turn = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const h = 1 - (2 * i + 1) / n;
    const s = Math.sqrt(1 - h * h);
    points[3 * i] = center[0] + r * s * Math.cos(turn * i);
    points[3 * i + 1] = center[1] + r * h;
    points[3 * i + 2] = center[2] + r * s * Math.sin(turn * i);
  }
  const air = (1 + CAMERA_MARGIN) / (1 + CHOOSER.fitMargin);
  rest.points.forEach((v, i) => {
    const c = center[i % 3]!;
    points[3 * n + i] = c + (v - c) * air;
  });
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  points.forEach((v, i) => {
    min[i % 3] = Math.min(min[i % 3]!, v);
    max[i % 3] = Math.max(max[i % 3]!, v);
  });
  return { points, min, max };
}

/**
 * Where the eye rests on `model` in the chooser: `size` is the stage's in CSS pixels, `insetPx`
 * what lies over its edges in pixels, `fovDeg` the camera's field of view.
 */
export function chooserRestView(
  model: Model,
  size: StageSize,
  insetPx: FrameInset,
  fovDeg: number,
): CameraPose {
  const w = Math.max(1, size.width);
  const h = Math.max(1, size.height);
  const inset = {
    top: insetPx.top / h,
    bottom: insetPx.bottom / h,
    left: insetPx.left / w,
    right: insetPx.right / w,
  };
  const { azimuth, elevation } = finishAngles(chooserPoints(model), model.meta.finish);
  return fitView(
    chooserFitPoints(model),
    azimuth,
    elevation,
    fovDeg,
    w / h,
    CHOOSER.fitMargin,
    inset,
  );
}
