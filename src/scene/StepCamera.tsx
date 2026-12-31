import { CameraControls } from '@react-three/drei';
import type CameraControlsImpl from 'camera-controls';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { Matrix4, Vector3 } from 'three';
import {
  CAMERA_GLIDE_MS,
  CAMERA_MAX_DISTANCE_FACTOR,
  CAMERA_MAX_ELEVATION_DEG,
  CAMERA_MIN_DISTANCE_FACTOR,
  CAMERA_MIN_ELEVATION_DEG,
  REDUCED_MOTION_CAMERA_FADE_MS,
  REST_GLIDE_DELAY_MS,
} from '../engine/constants.ts';
import { smootherstep } from '../engine/motion/ease.ts';
import { atRest } from '../engine/motion/playhead.ts';
import { solvedVersion } from '../engine/motion/prepared.ts';
import {
  motionPoints,
  restPoints,
  settlesOnto,
  type CameraPose,
  type FrameInset,
  type FramingPoints,
} from '../engine/motion/framing.ts';
import type { Model } from '../engine/types.ts';
import { cameraCorner, cameraInset, setResetHandler, useCameraView } from '../state/camera.ts';
import { framingIn } from '../state/framing.ts';
import { finishPhase, flourishDuration, setFlourishHeight, showsFinish } from '../state/finish.ts';
import { waitsToMove } from '../state/finished.ts';
import {
  columnScale,
  EYE_FLOOR,
  eyeRoom,
  keepOut,
  nearFor,
  nearReach,
  turnRoom,
} from './cameraClearance.ts';
import { crossFade } from './cameraFade.ts';
import { glimpsed, useGlimpse } from '../state/glimpse.ts';
import { useHelperToggles } from '../state/helpers.ts';
import { paperNow } from '../state/paperNow.ts';
import { playhead, usePlayer, viewStep } from '../state/player.ts';
import { keepDrawing } from '../state/redraw.ts';
import { reducedMotion } from '../state/reducedMotion.ts';
import {
  clonePose,
  copyPose,
  farFrom,
  lerpPose,
  offsetOf,
  poseFrom,
  poseMoved,
} from './cameraMath.ts';
import { eye, showView, type ViewFrame } from './cameraViews.ts';
import { spots, spotsReach } from './cornerBox.ts';
import { finishView } from './finishView.ts';
import { flourishHeight } from './flourishLift.ts';
import { CAMERA } from './view.ts';
import { PASSAGE, TUTORIAL } from '../design/pages.ts';
import { stepView } from './stepView.ts';
import { seenFrom } from './eyeNow.ts';
import { paperInside } from './paperInside.ts';
import { givesRoom } from './paperRoom.ts';
import { withPassage, type TakePassage } from './withPassage.ts';
import {
  passageEyeMs,
  passageFrame,
  passageOf,
  passageOpens,
  passageMayBloom,
  passagePaperMs,
  passageRate,
} from '../state/passage.ts';

/** A glide from one pose to another, `t` ms in. */
interface Glide {
  from: CameraPose;
  to: CameraPose;
  t: number;
  dur: number;
  /** Reduced motion: a cross-fade (a cut under a fading still) instead of a glide. */
  fade: boolean;
  /** The eye's move in a passage (`passage.ts`): it runs at the passage's rate. */
  passage?: boolean;
  /**
   * In a passage into a fold: a view further back, which the eye keeps to while the paper's
   * widest moves pass, and `leadMs`, the time of its move there, ms.
   */
  via?: CameraPose;
  leadMs?: number;
  /**
   * Under a drag of the steps line: the playheads at which the eye sets out and is there, and the
   * share of the way the drag has taken the eye so far, which the glide's own ease then overtakes.
   */
  enter?: number;
  by?: number;
  share: number;
  /** How fast that share changes under the finger, a millisecond. */
  rate: number;
  /** What the paper as drawn asked of that share: no less than `floor`, no more than `cap`. */
  floor: number;
  cap: number;
  /** Which way the paper came into the step the glide goes to: 1 on, -1 back. */
  way?: number;
}

/** What the director remembers between frames. */
interface Memory {
  model: Model | null;
  k: number;
  aspectKey: number;
  goal: CameraPose | null;
  /** The pose written last frame: a different camera now means the visitor moved it. */
  written: CameraPose;
  moved: boolean;
  glide: Glide | null;
  /** The steps line is dragged, or was and the paper has not come to rest since. */
  dragged: boolean;
  /** The player's playhead as last seen, and which way it last went: 1 on, -1 back. */
  p: number;
  way: number;
  /** The finger was on the steps line in the last frame. */
  held: boolean;
  /** The playhead the eye is led by under a drag: the paper's, with `CAMERA.dragPlay` of the line as play. */
  led: number;
  goals: Map<string, CameraPose | null>;
  off: boolean;
  /** The size changed: reframe at once. */
  reframe: boolean;
  /** The covered margins last fitted (rounded px: top, bottom, left, right). */
  inset: [number, number, number, number];
  /**
   * The corner box the paper keeps out of, last fitted (rounded px: width, height, clear; 1 when it
   * is the right corner; 1 when the finished model stays under its whole row).
   */
  corner: [number, number, number, number, number];
  /** A fold is playing and its paper reaches the corner box, or has reached it since the last rest. */
  under: boolean;
  /** When `under` began, ms (`performance.now()`). */
  underSince: number;
  /** The covered margins changed: refit and glide. */
  refit: boolean;
  /** How long the fold has rested at this step, ms; the rest frame is judged once. */
  restFor: number;
  restTried: boolean;
  /** The goal is the resting frame. */
  settled: boolean;
  /** `solvedVersion()` the cached goals were framed with. */
  solved: number;
  /** The "Other angle" helper is on; a change glides even when the visitor has the camera. */
  alt: boolean;
  altChanged: boolean;
  /** The model rests finished on its last step: the finished view. */
  finish: boolean;
  /** The finished view began or ended: glide even when the visitor has the camera. */
  finishChanged: boolean;
  /** The least zoom distance of the step's limits; 0 while the limits are wide (a glide). */
  floor: number;
  /** The height of the eye in the step's own view, meters over the slab's top. */
  lowest: number;
  /** The view of a resting step that the finished model is shown in place of, to go back to. */
  leftView: {
    k: number;
    p: number;
    pose: CameraPose;
    moved: boolean;
    settled: boolean;
    restTried: boolean;
  } | null;
  /** The box the paper is in, kept until the step, its rest or the solved motions change. */
  paper: { model: Model; key: string; box: FramingPoints } | null;
  /** The eye was inside that box when it became the box: it is not moved out. */
  within: boolean;
}

/** What the player would say if its model rested finished, for the frames that show it so. */
const atEnd = { p: 0, target: 0, scrubbing: false, before: false };
function playerAtEnd(n: number): typeof atEnd {
  atEnd.p = n;
  atEnd.target = n;
  return atEnd;
}

const makePose = (): CameraPose => ({ target: [0, 0, 0], azimuth: 0, elevation: 0, distance: 1 });

const scratch = {
  pos: new Vector3(),
  spot: new Vector3(),
  view: new Matrix4(),
  tgt: new Vector3(),
  cur: makePose(),
  mid: makePose(),
  off: [0, 0, 0] as [number, number, number],
};

/** Reads the camera's current pose into `out`. */
function readPose(cc: CameraControlsImpl, out: CameraPose): void {
  cc.getPosition(scratch.pos, false);
  cc.getTarget(scratch.tgt, false);
  poseFrom(
    [scratch.pos.x, scratch.pos.y, scratch.pos.z],
    [scratch.tgt.x, scratch.tgt.y, scratch.tgt.z],
    out,
  );
}

function startGlide(m: Memory, from: CameraPose, to: CameraPose, ms = CAMERA_GLIDE_MS): void {
  const reduced = reducedMotion();
  m.glide = {
    from: clonePose(from),
    to,
    t: 0,
    dur: reduced ? REDUCED_MOTION_CAMERA_FADE_MS : ms,
    fade: reduced,
    share: 0,
    rate: 0,
    floor: 0,
    cap: 1,
  };
}

/** Puts the controls, and the eye with them, at `p` at once. */
function place(cc: CameraControlsImpl, p: CameraPose): void {
  offsetOf(p, scratch.off);
  const [t0, t1, t2] = p.target;
  void cc.setLookAt(
    t0 + scratch.off[0],
    t1 + scratch.off[1],
    t2 + scratch.off[2],
    t0,
    t1,
    t2,
    false,
  );
}

/** Puts the eye at `p` as the view's own doing: a camera found elsewhere is the visitor's. */
function write(m: Memory, cc: CameraControlsImpl, p: CameraPose): void {
  place(cc, p);
  copyPose(m.written, p);
}

/**
 * Orbit limits are fixed factors of the step's own distance. The nearest is further out where the
 * resting paper stands in the way, so that a turn never has to push the eye back from it.
 */
function setLimits(
  m: Memory,
  cc: CameraControlsImpl,
  goal: CameraPose | null,
  wide: boolean,
): void {
  if (!goal || wide) {
    m.floor = 0;
    cc.minDistance = CAMERA.minDistance * 0.01;
    cc.maxDistance = CAMERA.maxDistance * 100;
    return;
  }
  m.floor = goal.distance * CAMERA_MIN_DISTANCE_FACTOR;
  offsetOf(goal, scratch.off);
  m.lowest = goal.target[1] + scratch.off[1];
  cc.minDistance = m.floor;
  if (m.model) {
    const room = CAMERA.nearMin * nearReach(eye.fov, eye.aspect);
    const paper = restPoints(m.model, Math.max(0, m.k));
    const clear = turnRoom(goal.target, paper, room, Math.min(EYE_FLOOR + room, m.lowest));
    cc.minDistance = Math.min(goal.distance, Math.max(m.floor, clear));
  }
  cc.maxDistance = goal.distance * CAMERA_MAX_DISTANCE_FACTOR;
}

/**
 * After the controls have moved the camera: while the visitor has it, the eye is kept out of the
 * box the paper is in and a little above the slab's top and the rocks beside it (though never
 * higher than the step's own view starts). Then the near distance is set from the room round the
 * eye, so nothing drawn is cut open.
 */
function keepClear(
  m: Memory,
  cc: CameraControlsImpl,
  model: Model,
  size: { width: number; height: number },
): void {
  const reach = nearReach(eye.fov, eye.aspect);
  const room = CAMERA.nearMin * reach;
  const { pos } = scratch;
  cc.getPosition(pos, false);
  // The box the paper is in: its own at rest on step k, the whole fold's while that plays.
  const k = Math.max(0, m.k);
  const resting = k === 0 || glimpsed() || usePlayer.getState().p === k;
  const key = `${k}:${resting ? 'r' : 'm'}:${m.solved}`;
  const changed = m.paper === null || m.paper.model !== model || m.paper.key !== key;
  if (changed) {
    const box = resting ? restPoints(model, k) : motionPoints(model, k - 1);
    m.paper = { model, key, box };
  }
  const { box } = m.paper!;
  // While a fold plays, its paper may pass the way back's corner: the link steps back, once, until
  // the paper rests, or "Step through" pauses it elsewhere, and never for a mere blink. The fold's
  // whole reach is tried first, since it is a few points; only a fold that can reach the box has
  // its drawn paper looked at. In a passage the player rests and the paper does not.
  const now = performance.now();
  const passing = passageOf(model);
  const still = !passing && (resting || atRest(playhead()));
  const held = m.under && (!still || now - m.underSince < TUTORIAL.stepBackMinMs);
  const under =
    held ||
    (m.corner[1] > 0 &&
      (passing || (!resting && reachesCornerNow(box, m.corner, size))) &&
      paperInCorner(m.corner, size));
  // The link comes back in a frame after the paper's last: ask for it.
  if (held && still) keepDrawing();
  if (under !== m.under) {
    m.under = under;
    m.underSince = now;
    useCameraView.setState({ under });
  }
  // An eye the box came to (the fold began round a view the visitor chose) is left where it is.
  const inside = columnScale(pos.x, pos.y, pos.z, box, room) > 1;
  if (changed) m.within = inside;
  else if (!inside) m.within = false;
  if (m.moved && m.floor > 0) {
    const at = scratch.off;
    at[0] = pos.x;
    at[1] = pos.y;
    at[2] = pos.z;
    if (keepOut(at, m.within ? null : box, room, Math.min(EYE_FLOOR + room, m.lowest))) {
      void cc.setPosition(at[0], at[1], at[2], false);
      cc.update(0);
      cc.getPosition(pos, false);
    }
  }
  setNear(nearFor(eyeRoom(pos.x, pos.y, pos.z, box), reach));
}

function setNear(near: number): void {
  if (Math.abs(near - eye.near) <= CAMERA.nearStep) return;
  eye.near = near;
  eye.updateProjectionMatrix();
}

const insetFrac: FrameInset = { top: 0, bottom: 0, left: 0, right: 0 };

/** The covered margins as fractions of the canvas, in `insetFrac`. */
function fractions(m: Memory, width: number, height: number): FrameInset {
  insetFrac.top = m.inset[0] / Math.max(1, height);
  insetFrac.bottom = m.inset[1] / Math.max(1, height);
  insetFrac.left = m.inset[2] / Math.max(1, width);
  insetFrac.right = m.inset[3] / Math.max(1, width);
  return insetFrac;
}

/** The finished model from its finished view, cached like the step goals. */
function finishGoal(m: Memory, model: Model, size: { width: number; height: number }): CameraPose {
  const i = m.inset;
  const key = `z:${m.aspectKey}:${i[0]},${i[1]},${i[2]},${i[3]}:${m.corner.join(',')}`;
  let g = m.goals.get(key);
  if (!g) {
    g = finishView(
      restPoints(model, model.steps.length),
      model.meta.finish,
      eye.fov,
      m.aspectKey / 100,
      fractions(m, size.width, size.height),
      m.corner,
      size,
    );
    m.goals.set(key, g);
  }
  return g;
}

/** The goal for the playhead target `k`, cached per model, size, margins and direction. */
function goalFor(
  m: Memory,
  model: Model,
  k: number,
  back: boolean,
  rest: boolean,
  size: { width: number; height: number },
): CameraPose | null {
  if (m.finish) return finishGoal(m, model, size);
  const i = m.inset;
  const c = m.corner;
  const key = `${rest ? 'r' : k}:${rest ? k : ''}${back ? 'b' : 'f'}${m.alt ? 'a' : ''}:${m.aspectKey}:${i[0]},${i[1]},${i[2]},${i[3]}:${c.join(',')}`;
  let g = m.goals.get(key);
  if (g === undefined) {
    g = stepView(
      model,
      { k, back, rest, alt: m.alt },
      eye.fov,
      m.aspectKey / 100,
      fractions(m, size.width, size.height),
      c,
      size,
    );
    m.goals.set(key, g);
  }
  return g;
}

/**
 * Whether the paper as drawn this frame has a vertex in the corner box, from the camera as it
 * stands. Every `CAMERA.cornerStride`th vertex is tried: the mesh is far finer than the box.
 */
function paperInCorner(
  corner: readonly number[],
  size: { width: number; height: number },
): boolean {
  const p = paperNow.positions;
  if (!p) return false;
  const bx = (corner[0]! + corner[2]!) / Math.max(1, size.width);
  const by = (corner[1]! + corner[2]!) / Math.max(1, size.height);
  const right = corner[3] === 1;
  const e = scratch.view.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse).elements;
  const step = 3 * CAMERA.cornerStride;
  for (let j = 0; j < paperNow.count; j += step) {
    const x = p[j]!;
    const y = p[j + 1]!;
    const z = p[j + 2]!;
    const w = e[3]! * x + e[7]! * y + e[11]! * z + e[15]!;
    if (w <= 0) continue;
    const sx = ((e[0]! * x + e[4]! * y + e[8]! * z + e[12]!) / w + 1) / 2;
    const sy = (1 - (e[1]! * x + e[5]! * y + e[9]! * z + e[13]!) / w) / 2;
    if ((right ? 1 - sx : sx) < bx && sy < by) return true;
  }
  return false;
}

/** The same for the camera as it stands this frame, wherever the visitor has turned it. */
function reachesCornerNow(
  pts: FramingPoints,
  corner: readonly number[],
  size: { width: number; height: number },
): boolean {
  const p = pts.points;
  const v = scratch.spot;
  spots.length = 0;
  for (let j = 0; j < p.length; j += 3) {
    v.set(p[j]!, p[j + 1]!, p[j + 2]!).project(eye);
    // A point behind the eye has no place on the screen.
    if (v.z > 1) continue;
    spots.push((v.x + 1) / 2, (1 - v.y) / 2);
  }
  return spotsReach(corner, size);
}

/** How far along its way a glide is: its own ease, or further where a drag has taken it. */
const shareOf = (g: Glide): number => Math.max(smootherstep(Math.min(1, g.t / g.dur)), g.share);

/** Whether the playhead `p` is past the place where a drag's glide sets out, on its way. */
const setOut = (g: Glide, p: number): boolean =>
  g.enter !== undefined && (p - g.enter) * (g.way ?? 1) > 0;

/** Where on its way the playhead `p` wants a drag's glide: null for a glide no drag leads. */
function wantedShare(g: Glide, p: number): number | null {
  if (g.enter === undefined || g.by === undefined || g.passage || g.fade) return null;
  const u = Math.min(1, Math.max(0, (p - g.enter) / (g.by - g.enter)));
  return Math.min(g.cap, Math.max(g.floor, u * u * (3 - 2 * u)));
}

/**
 * While the steps line is dragged the paper moves as fast as the finger, and the glide to the
 * step's frame, which sets out slowly, would be left behind. So the eye goes with the playhead: it
 * sets out a little before the paper comes into the step and is there a little after. While the
 * finger is down (`held`) the playhead says where the eye belongs, and the eye eases there on a
 * spring of `CAMERA.dragEaseMs`: it comes to stand when the finger stands, goes back when the finger does,
 * and a hand that moves in whole pixels or outruns it is followed evenly. Let go, what is left of
 * the way is a plain glide on its own clock.
 */
function leadOn(g: Glide, p: number, dtMs: number): void {
  const wanted = wantedShare(g, p);
  if (wanted === null) return;
  // A critically damped spring, exact for any frame time: the eye neither starts nor stops at once.
  const w = 1 / CAMERA.dragEaseMs;
  const off = g.share - wanted;
  const fall = Math.exp(-w * dtMs);
  const pull = g.rate + w * off;
  g.share = wanted + (off + pull * dtMs) * fall;
  g.rate = (g.rate - pull * w * dtMs) * fall;
}

/**
 * Sets the playheads at which a glide to step `k`'s frame sets out and is there under a drag. The
 * paper came in over the step's near end (`onward`), or over its far end, or (`entered` false)
 * left its rest at that end. `ahead` is how far before the step's edge the eye sets out, signed;
 * what leads the eye runs `play` behind the paper, and the places allow for it.
 */
function leadFrom(
  g: Glide,
  k: number,
  entered: boolean,
  onward: boolean,
  ahead: number,
  play: number,
): void {
  g.way = onward ? 1 : -1;
  const edge = g.way > 0 ? k - 1 : k;
  const lag = g.way * play;
  g.enter = entered ? edge - ahead - lag : edge;
  g.by = edge + g.way * (CAMERA.dragLead - CAMERA.dragAhead) - lag;
}

/**
 * The backstop of `leadOn`, once the paper is posed: should the paper as drawn pass the edge of
 * the picture, the eye goes on along its way just as far as the paper needs, or, where it has set
 * out for the next step while the paper is still in this one, back as far as the paper needs.
 */
function keepUp(m: Memory, cc: CameraControlsImpl, size: { width: number; height: number }): void {
  const held = usePlayer.getState().scrubbing;
  if (held) m.dragged = true;
  else if (atRest(playhead())) m.dragged = false;
  const g = m.glide;
  const { positions, count } = paperNow;
  if (!m.dragged || !g || g.passage || g.fade || !positions) return;
  const margin = PASSAGE.roomMargin * Math.min(size.width, size.height);
  const holds = (share: number): boolean => {
    lerpPose(g.from, g.to, share, scratch.mid);
    return paperInside(positions, count, scratch.mid, eye.fov, size, margin);
  };
  const now = held && g.enter !== undefined ? g.share : shareOf(g);
  if (holds(now)) return;
  // On along the way where its end holds the paper, else back toward where the eye came from.
  const on = holds(1);
  if (!on && !holds(0)) return;
  let no = now;
  let yes = on ? 1 : 0;
  while (Math.abs(yes - no) > CAMERA.keepUpStep) {
    const share = (no + yes) / 2;
    if (holds(share)) yes = share;
    else no = share;
  }
  if (on) g.floor = Math.max(g.floor, yes);
  else g.cap = Math.min(g.cap, yes);
  g.share = yes;
  g.rate = 0;
  holds(yes);
  place(cc, scratch.mid);
  cc.update(0);
  eye.updateMatrixWorld();
  copyPose(m.written, scratch.mid);
  copyPose(seenFrom, scratch.mid);
}

/**
 * The finished model comes in the step's place, or goes: the paper and the eye change in one frame,
 * under a fading still of the picture before. True when the eye's place is to be found anew.
 */
function swapGlimpse(m: Memory, cc: CameraControlsImpl, { gl, scene, camera }: ViewFrame): boolean {
  const { asked, shown } = useGlimpse.getState();
  if (asked === shown || m.k < 0) return false;
  crossFade(gl, scene, camera, TUTORIAL.glimpseFadeMs);
  if (asked) {
    const { p } = usePlayer.getState();
    const { k, moved, settled, restTried } = m;
    readPose(cc, scratch.cur);
    // An eye on its way has no place to come back to: it is then put where it was going.
    m.leftView = m.glide ? null : { k, p, pose: clonePose(scratch.cur), moved, settled, restTried };
  }
  useGlimpse.setState({ shown: asked });
  m.reframe = true;
  return true;
}

/** One frame of the view: which picture is wanted, how the eye goes there, and the visitor's hand. */
function aim(
  m: Memory,
  cc: CameraControlsImpl,
  model: Model,
  frame: ViewFrame,
  take: TakePassage,
): CameraPose | null {
  const { dtMs, size, gl, scene, camera } = frame;
  const aspectKey = Math.round((size.width / Math.max(1, size.height)) * 100);
  const swapped = swapGlimpse(m, cc, frame);
  const n = model.steps.length;
  const glimpse = glimpsed();
  const player = glimpse ? playerAtEnd(n) : usePlayer.getState();
  // While scrubbing, frame the step the playhead is inside, not the one it will settle on.
  // A move that waits for its motions leaves the camera where it is, with the paper.
  const waits = waitsToMove(model) && player.p !== player.target;
  // Under a drag the eye sets out for the step the paper is about to enter, a little ahead of it.
  // (The live playhead: the store's is not written while a fold plays.)
  const live = playhead().p;
  if (live !== m.p) {
    m.way = Math.sign(live - m.p);
    m.p = live;
  }
  // A glide that has set out keeps its way while the playhead is past its start, however the
  // finger trembles: the eye then goes back along the same way, and takes no other.
  const drag = m.glide && !m.glide.passage && setOut(m.glide, player.p) ? m.glide : null;
  const way = drag ? drag.way! : m.way;
  const early = player.scrubbing && !waits && !reducedMotion();
  const ahead = early ? way * CAMERA.dragAhead : 0;
  // The finger let go: what is left of the way is a plain glide from here.
  if (m.held && !player.scrubbing && m.glide?.enter !== undefined && !m.glide.fade) {
    readPose(cc, scratch.cur);
    startGlide(m, scratch.cur, m.glide.to);
  }
  // The line is taken hold of while a glide is on its way: the eye goes on from where it is.
  if (!m.held && player.scrubbing && m.glide && wantedShare(m.glide, player.p) !== null) {
    m.glide.share = shareOf(m.glide);
    m.glide.rate = 0;
    m.glide.floor = Math.max(m.glide.floor, m.glide.share);
  }
  m.held = player.scrubbing;
  // The play between the playhead and what leads the eye, in steps.
  const play = CAMERA.dragPlay * model.steps.length;
  const k = Math.min(
    model.steps.length,
    Math.max(0, glimpse ? n : player.scrubbing || waits ? Math.ceil(player.p + ahead) : viewStep()),
  );
  const fresh = m.model !== model;
  if (fresh) {
    m.model = model;
    m.goals.clear();
    m.k = -1;
  }
  // A solved motion put in after a goal was framed by posing the paper changes its reach: frame
  // again and glide to it. The baked framing sets hold every motion already.
  const solved = solvedVersion();
  if (solved !== m.solved) {
    m.solved = solved;
    if (!framingIn(model)) {
      m.goals.clear();
      m.refit = true;
    }
  }
  // The covered margins (the interface over the scene), rounded so noise does not refit.
  const ci = m.inset;
  let reshaped = false;
  const t = Math.round(cameraInset.top);
  const b = Math.round(cameraInset.bottom);
  const l = Math.round(cameraInset.left);
  const r = Math.round(cameraInset.right);
  const cw = Math.round(cameraCorner.width);
  const ch = Math.round(cameraCorner.height);
  const cr = cameraCorner.right ? 1 : 0;
  const row = cameraCorner.row ? 1 : 0;
  if (
    m.corner[0] !== cw ||
    m.corner[1] !== ch ||
    m.corner[2] !== cameraCorner.clear ||
    m.corner[3] !== cr ||
    m.corner[4] !== row
  ) {
    m.corner = [cw, ch, cameraCorner.clear, cr, row];
    m.refit = true;
    reshaped = true;
  }
  if (ci[0] !== t || ci[1] !== b || ci[2] !== l || ci[3] !== r) {
    ci[0] = t;
    ci[1] = b;
    ci[2] = l;
    ci[3] = r;
    m.refit = true;
    reshaped = true;
  }
  const resized = aspectKey !== m.aspectKey;
  if (reshaped || resized) m.leftView = null;
  if (resized) {
    m.aspectKey = aspectKey;
    m.goals.clear();
    reshaped = true;
  }
  // The resting frame was taken, or turned down, for a picture of another shape (the window
  // resized, a phone turned, the card laid out late): judge it for this one, at once.
  if (reshaped && m.restTried && !m.finish && m.k >= 0) {
    const motion = goalFor(m, model, m.k, false, false, size);
    const rest = goalFor(m, model, m.k, false, true, size);
    m.settled = motion !== null && settlesOnto(rest, motion);
  }
  if (resized) {
    // A resize reframes at once, unless the visitor has the camera: then only the goal moves.
    if (m.k >= 0 && m.moved) m.goal = goalFor(m, model, m.k, false, m.settled, size);
    else m.reframe = true;
  }
  // The "Other angle" helper: frame from the step's second view, or back, and glide there.
  const alt = useHelperToggles.getState().alt;
  if (alt !== m.alt) {
    m.alt = alt;
    m.altChanged = true;
    m.refit = true;
    m.settled = false;
    m.restTried = false;
    m.restFor = 0;
  }
  // The finish was asked for: frame the model from its finished view, gliding over the flourish.
  const fin = finishPhase();
  const finish =
    glimpse || (waits ? m.k < 0 || m.finish : showsFinish(fin) && k === model.steps.length);
  if (finish !== m.finish) {
    m.finish = finish;
    m.finishChanged = true;
    m.refit = true;
    m.settled = false;
    // The finished view is the resting frame: no settling glide after it.
    m.restTried = finish;
    m.restFor = 0;
    // Back from it over paper that lies still: the step's resting frame at once, in one move.
    if (!finish && k === m.k && player.p === k) {
      const motion = goalFor(m, model, k, false, false, size);
      m.settled = motion !== null && settlesOnto(goalFor(m, model, k, false, true, size), motion);
      m.restTried = true;
    }
  }
  // The visitor's hand on the camera: it no longer matches what was written.
  if (m.k >= 0 && !m.reframe) {
    readPose(cc, scratch.cur);
    // Where a passage from this page would start.
    if (!m.glide) copyPose(seenFrom, scratch.cur);
    if (poseMoved(scratch.cur, m.written)) {
      m.moved = true;
      m.glide = null;
      setLimits(m, cc, m.goal, false);
      copyPose(m.written, scratch.cur);
    }
  }
  // The resting frame fits the paper at rest only: once the playhead is back inside the step
  // (scrubbed into it, or replayed), frame the step's whole motion again.
  if (m.settled && k === m.k && player.p !== k) {
    m.settled = false;
    m.restTried = false;
    m.restFor = 0;
    m.refit = true;
  }
  if (k !== m.k || m.reframe || m.refit) {
    // Back from the finished model the eye was last on the step that was left, not on the finish:
    // a step come to from there by Next is not arrived at backwards.
    const from = swapped && !glimpse ? (m.leftView?.k ?? k) : m.k;
    const back = from >= 0 && k < from;
    const snap = m.k < 0 || m.reframe;
    // A page come to in a passage: the eye starts where the last view left it.
    const handed = m.k < 0 ? take(model, player.before ? player.p : k) : null;
    const onTheWay = m.glide?.passage === true && passageOf(model);
    const stepChanged = k !== m.k;
    const angled = m.altChanged;
    const altChanged = m.altChanged || m.finishChanged;
    const flourish = m.finishChanged && fin === 'flourish';
    const glideMs = flourish ? flourishDuration() : CAMERA_GLIDE_MS;
    m.reframe = false;
    m.refit = false;
    m.altChanged = false;
    m.finishChanged = false;
    m.k = k;
    if (stepChanged) {
      m.settled = false;
      m.restTried = m.finish;
      m.restFor = 0;
    }
    // Back from the finished model to a step that has not moved: its view as it was left.
    const left = swapped && !glimpse ? m.leftView : null;
    const same = left && left.k === k && left.p === player.p && player.target === k ? left : null;
    if (same) {
      m.settled = same.settled;
      m.restTried = same.restTried;
    }
    const goal = goalFor(m, model, k, back, m.settled, size);
    m.goal = goal ?? goalFor(m, model, k, back, false, size);
    // Under a drag the eye may have set out for step k while the paper is still in the step
    // beside it: that step's frame, where the eye's way begins.
    const inStep = Math.min(model.steps.length, Math.max(0, Math.ceil(player.p)));
    const lead =
      early && k !== inStep && !finish ? goalFor(m, model, inStep, false, false, size) : null;
    if (handed) {
      // The paper comes to rest on this step: the eye goes to the step's resting frame in the
      // one move, where it would otherwise settle onto it afterwards.
      if (k > 0 && player.p === k) {
        const rest = goalFor(m, model, k, false, true, size);
        m.restTried = true;
        if (rest && settlesOnto(rest, m.goal!)) {
          m.settled = true;
          m.goal = rest;
        }
      }
      place(cc, handed);
      copyPose(m.written, handed);
      // An opening paper passes through moves the step's own view has no room for (a sheet
      // turned over, a fold swung open): the eye keeps to the widest of their views until
      // they are over, and comes in as the last of them ends, in the one move. One that opens
      // in a single motion passes through none of them.
      let via: CameraPose | null = null;
      if (passageOpens() && !passageMayBloom()) {
        for (let j = 1; j <= PASSAGE.lastSteps && k + j < model.steps.length; j++) {
          const wide = goalFor(m, model, k + j, false, false, size);
          if (wide && wide.distance > (via ?? m.goal!).distance * PASSAGE.widerBy) via = wide;
        }
      }
      startGlide(m, handed, m.goal!, via ? passagePaperMs() : passageEyeMs());
      m.glide!.passage = true;
      if (via) {
        m.glide!.via = via;
        m.glide!.leadMs = passageEyeMs();
      }
      setLimits(m, cc, null, true);
      m.moved = false;
    } else if (onTheWay && m.glide) {
      // The picture's shape or the card changed on the way: the same move, to the new place.
      m.glide.to = m.goal!;
    } else if (snap && lead) {
      // The picture changed shape under a drag whose eye has set out for the next step while the
      // paper is still in this one: the eye is put on its way between the two frames, where the
      // playhead has it, since the next step's frame alone would not hold the paper.
      startGlide(m, lead, m.goal!);
      leadFrom(m.glide!, k, true, k > inStep, ahead, play);
      m.glide!.share = wantedShare(m.glide!, m.led) ?? 0;
      setLimits(m, cc, null, true);
      m.moved = false;
    } else if (snap) {
      write(m, cc, same?.pose ?? m.goal!);
      m.glide = null;
      m.moved = same?.moved ?? false;
      setLimits(m, cc, m.goal, false);
    } else if (stepChanged || altChanged || !m.moved) {
      // A drag that sets out from a resting view gives the eye a smaller start on the paper.
      const rested = m.glide === null && player.scrubbing;
      readPose(cc, scratch.cur);
      startGlide(m, scratch.cur, m.goal!, glideMs);
      // For a drag: the paper came in over the step's near end or its far one, or it left its rest
      // at one. A glide begun anew within a step (the card laid out again) keeps the paper's way.
      if (!angled && !finish) {
        const onward = stepChanged ? !back : live < k && way > 0;
        const edge = onward ? k - 1 : k;
        const near = Math.abs(live - edge) < CAMERA.dragAhead;
        const head = rested && near ? (ahead * CAMERA.dragAheadRest) / CAMERA.dragAhead : ahead;
        leadFrom(m.glide!, k, stepChanged || live !== k, onward, head, play);
      }
      setLimits(m, cc, null, true);
      m.moved = false;
    }
    // The model rises as far as this glide leaves it room to (a resize puts the camera at its
    // goal at once: then as far as the goal does).
    if (finish && fin === 'flourish' && (flourish || snap)) {
      const { points } = restPoints(model, k);
      setFlourishHeight(flourishHeight(points, m.glide?.from ?? m.goal!, m.goal!, eye.fov));
    }
  }
  // Once the fold has rested, settle onto the resting frame when it is clearly closer, or further
  // back for the sake of the fold that follows.
  const resting =
    !waits &&
    !player.scrubbing &&
    !player.before &&
    player.p === k &&
    k > 0 &&
    !m.moved &&
    m.glide === null;
  if (resting && !m.restTried) {
    m.restFor += dtMs;
    if (m.restFor >= REST_GLIDE_DELAY_MS) {
      const rest = goalFor(m, model, k, false, true, size);
      m.restTried = true;
      if (m.goal && settlesOnto(rest, m.goal)) {
        m.settled = true;
        m.goal = rest;
        readPose(cc, scratch.cur);
        startGlide(m, scratch.cur, rest);
        setLimits(m, cc, null, true);
      }
    }
  } else if (!resting && !m.restTried) {
    m.restFor = 0;
  }
  // Reduced motion: cut to the goal under a fading still of the old view.
  if (m.glide?.fade && crossFade(gl, scene, camera)) {
    m.glide.t = m.glide.dur;
  }
  // In a passage, and as the eye comes home from one, `withPassage` puts it there.
  let carried: CameraPose | null = null;
  if (m.glide) {
    const g = m.glide;
    // Under the finger a drag's glide does not run by its own clock: the playhead leads it.
    const held = player.scrubbing && g.enter !== undefined && !g.fade && !g.passage;
    if (!held) g.t += g.passage ? passageFrame(dtMs) * passageRate() : dtMs;
    // In a passage the eye leads: it is well back before the opening paper is at its largest.
    const u = Math.min(1, g.t / g.dur);
    if (g.via) {
      const lead = Math.min(1, g.t / (g.leadMs ?? g.dur));
      lerpPose(g.from, g.via, smootherstep(lead ** PASSAGE.eyeLead), scratch.mid);
      const inward = Math.max(0, (u - PASSAGE.eyeInFrom) / (1 - PASSAGE.eyeInFrom));
      lerpPose(scratch.mid, g.to, smootherstep(inward), scratch.mid);
    } else if (g.passage) {
      lerpPose(g.from, g.to, smootherstep(u ** PASSAGE.eyeLead), scratch.mid);
    } else {
      // What leads the eye follows the playhead with some play, against a hand that trembles.
      const at = playhead().p;
      // Off the finger it runs behind the paper as far as it would in an even drag.
      m.led = player.scrubbing
        ? Math.min(at + play, Math.max(at - play, m.led))
        : at - m.way * play;
      if (held) leadOn(g, m.led, dtMs);
      lerpPose(g.from, g.to, held ? g.share : shareOf(g), scratch.mid);
    }
    if (g.passage) carried = scratch.mid;
    else {
      write(m, cc, scratch.mid);
      copyPose(seenFrom, scratch.mid);
    }
    if (g.t >= g.dur) {
      m.glide = null;
      setLimits(m, cc, m.goal, false);
    }
  } else if (givesRoom() && m.goal && !m.moved) {
    // The passage is over and the eye still stands back for its paper: it comes home, eased.
    copyPose(scratch.mid, m.goal);
    carried = scratch.mid;
  }
  // Drawing on demand: a glide is under way, or the wait before the settling glide is running.
  if (m.glide !== null || (resting && !m.restTried)) keepDrawing();
  const off = m.moved && m.glide === null && m.goal !== null && farFrom(m.written, m.goal);
  if (off !== m.off) {
    m.off = off;
    useCameraView.setState({ off });
  }
  return carried;
}

/**
 * The tutorial's view: frames each step from the engine's framing data, glides between steps in
 * spherical coordinates, hands over to the visitor's orbit and glides back on the next step or
 * "Reset view". Per-frame work mutates reused objects; the interface hears only about `off`.
 */
export function StepCamera({ model }: { model: Model | null }) {
  const ref = useRef<CameraControlsImpl>(null);
  const mem = useRef<Memory>({
    model: null,
    k: -1,
    aspectKey: 0,
    goal: null,
    written: makePose(),
    moved: false,
    glide: null,
    dragged: false,
    p: 0,
    way: 0,
    held: false,
    led: 0,
    goals: new Map(),
    off: false,
    reframe: false,
    inset: [0, 0, 0, 0],
    corner: [0, 0, 0, 0, 0],
    under: false,
    underSince: 0,
    refit: false,
    restFor: 0,
    restTried: false,
    settled: false,
    solved: solvedVersion(),
    alt: false,
    altChanged: false,
    finish: false,
    finishChanged: false,
    floor: 0,
    lowest: 0,
    leftView: null,
    paper: null,
    within: false,
  });

  useEffect(() => {
    const m = mem.current;
    const cc = ref.current;
    if (!cc) return;
    const reset = (): void => {
      if (!m.goal) return;
      readPose(cc, scratch.cur);
      startGlide(m, scratch.cur, m.goal);
      setLimits(m, cc, null, true);
      m.moved = false;
    };
    setResetHandler(reset);
    return () => setResetHandler(null);
  }, []);

  useLayoutEffect(() => {
    if (!model) return;
    return showView(
      withPassage({
        glides: true,
        aim: (frame, take) =>
          ref.current ? aim(mem.current, ref.current, model, frame, take) : null,
        put: (pose) => {
          if (ref.current) write(mem.current, ref.current, pose);
        },
        settle: ({ size }) => {
          if (!ref.current) return;
          keepUp(mem.current, ref.current, size);
          keepClear(mem.current, ref.current, model, size);
        },
      }),
    );
  }, [model]);

  return (
    <CameraControls
      ref={ref}
      camera={eye}
      makeDefault
      minPolarAngle={(90 - CAMERA_MAX_ELEVATION_DEG) * (Math.PI / 180)}
      maxPolarAngle={(90 - CAMERA_MIN_ELEVATION_DEG) * (Math.PI / 180)}
    />
  );
}
