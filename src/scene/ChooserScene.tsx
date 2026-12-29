// The chooser's part of the scene: finished models on the stone, one in sight, which a visitor
// picks up and turns. The camera stands far enough off for every turn and never orbits, zooms or
// follows: picked up, the paper rises once to a fixed height, the eye with it, and it turns there
// about one still point.
import { useFrame } from '@react-three/fiber';
import { Suspense, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Quaternion, Vector3, type Group } from 'three';
import type { CameraPose } from '../engine/motion/framing.ts';
import type { Model } from '../engine/types.ts';
import { cameraInset } from '../state/camera.ts';
import { hand, useChooser } from '../state/chooser.ts';
import { passageOf, shownP, tickPassage } from '../state/passage.ts';
import { reducedMotion } from '../state/reducedMotion.ts';
import { keepDrawing } from '../state/redraw.ts';
import { crossFade } from './cameraFade.ts';
import { copyPose, lerpPose, offsetOf } from './cameraMath.ts';
import { eye, showView, type ViewFrame } from './cameraViews.ts';
import { givesRoom } from './paperRoom.ts';
import { chooserPoints, chooserRestView, turnBall } from './chooserView.ts';
import { CHOOSER } from '../design/pages.ts';
import { PaperMesh } from './paper/lazyPaper.ts';
import { setPaperHeld } from './paper/paperMaterial.ts';
import { setSunRise } from './sunReach.ts';
import { withPassage, type TakePassage } from './withPassage.ts';

export { Stage } from './Stage.tsx';

const DEG = Math.PI / 180;
const IDENTITY = new Quaternion();
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const smoother = (u: number): number => u * u * u * (u * (u * 6 - 15) + 10);

/** One model's paper on the stage: its group, and whether its buffers have been written. */
interface Slot {
  group: Group | null;
  up: boolean;
}

/**
 * A model on the row the eye travels along. The row is a line of places one picture's width apart,
 * so two papers are never over each other; the eye's place on it is `Work.pos`.
 */
interface Entry {
  index: number;
  model: Model;
  place: number;
  fit: Fit | null;
  /** The paper's turn, as drawn and as asked for. */
  q: Quaternion;
  qTo: Quaternion;
  /** How far it is off the stone, meters. */
  lift: number;
  /** Its own view: the resting one, raised with the paper once it is picked up. */
  pose: CameraPose;
  /** Taken out of the picture for a fade (reduced motion). */
  hidden: boolean;
}

/** What is fitted once for a model and a picture's shape. */
interface Fit {
  key: string;
  /** The finished paper's corners, xyz triples. */
  points: Float64Array;
  /** The middle of the ball every turn stays inside: what the paper turns about. */
  center: Vector3;
  /** How far off the stone the paper is held, meters: enough for every turn to clear it. */
  hold: number;
  /** The resting view, and its axes across and up the picture. */
  rest: CameraPose;
  right: Vector3;
  up: Vector3;
}

/** What the view keeps between frames. Nothing here is made anew in a frame. */
interface Work {
  slots: Map<number, Slot>;
  entries: Entry[];
  /** The model the hand has, or is being brought. */
  target: Entry | null;
  /** A paper has been drawn on the stone: the page may show the scene. */
  stands: boolean;
  /** The eye's place on the row, where it is going, and how fast it moves, places a millisecond. */
  pos: number;
  goal: number;
  vel: number;
  /** How unlike the two views the eye is between are, 0 to 1: the way between them takes longer. */
  unlike: number;
  /** The view before a new name came on the way, the eye's view as last made, and how far the
   * one has passed into the other, 0 to 1. */
  kept: CameraPose;
  drawn: CameraPose;
  keptFor: number;
  /** How far off the stone the light takes the paper to be, eased, and what it eases to. */
  held: number;
  heldTo: number;
  /** Reduced motion's change of model: time left of the fade to the stone alone, ms (0: none). */
  fade: number;
  /** The turn the hand last gave, degrees a millisecond, across and down. */
  vx: number;
  vy: number;
  /** Something moves in the frame just aimed, and the picture's shape or a model's fit is new. */
  moving: boolean;
  changed: boolean;
  pose: CameraPose;
  v: Vector3;
  right: Vector3;
  turn: Quaternion;
}

const newPose = (): CameraPose => ({ target: [0, 0, 0], azimuth: 0, elevation: 0, distance: 1 });

const makeWork = (): Work => ({
  slots: new Map(),
  entries: [],
  target: null,
  stands: false,
  pos: 0,
  goal: 0,
  vel: 0,
  unlike: 0,
  held: 0,
  heldTo: 0,
  kept: newPose(),
  drawn: newPose(),
  keptFor: 1,
  fade: 0,
  vx: 0,
  vy: 0,
  moving: false,
  changed: false,
  pose: newPose(),
  v: new Vector3(),
  right: new Vector3(),
  turn: new Quaternion(),
});

function fitOf(model: Model, width: number, height: number, key: string): Fit {
  const ball = turnBall(model);
  // The view the model's last step ends on, from as far off as its widest turn needs.
  const rest = chooserRestView(model, { width, height }, cameraInset, eye.fov);
  const off: [number, number, number] = [0, 0, 0];
  offsetOf(rest, off);
  const back = new Vector3(...off).normalize();
  const right = new Vector3(0, 1, 0).cross(back).normalize();
  return {
    key,
    points: chooserPoints(model).points,
    center: new Vector3(...ball.center),
    hold: Math.max(CHOOSER.liftMeters, ball.radius + CHOOSER.clearMeters - ball.center[1]),
    rest,
    right,
    up: new Vector3().crossVectors(back, right),
  };
}

/**
 * How far the eye has risen with a paper that is `lift` off the stone. A paper that only stirs
 * under the mouse leaves the eye where it is; one that is held has the eye with it.
 */
function eyeRise(fit: Fit, lift: number): number {
  const u = (lift - CHOOSER.hoverMeters) / (fit.hold - CHOOSER.hoverMeters);
  return fit.hold * clamp(u, 0, 1);
}

/** The model's box in the picture, for the page: where a mouse is over it. */
function measure(w: Work, fit: Fit, group: Group, width: number, height: number): void {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  group.updateMatrixWorld();
  eye.updateMatrixWorld();
  const p = fit.points;
  for (let i = 0; i < p.length; i += 3) {
    w.v
      .set(p[i]!, p[i + 1]!, p[i + 2]!)
      .applyMatrix4(group.matrixWorld)
      .project(eye);
    x0 = Math.min(x0, w.v.x);
    x1 = Math.max(x1, w.v.x);
    y0 = Math.min(y0, w.v.y);
    y1 = Math.max(y1, w.v.y);
  }
  hand.box.x = ((x0 + 1) / 2) * width;
  hand.box.y = ((1 - y1) / 2) * height;
  hand.box.w = ((x1 - x0) / 2) * width;
  hand.box.h = ((y1 - y0) / 2) * height;
}

/**
 * Tells the scene's component which papers to keep on the stage, and the page which is in hand:
 * none until the first one is drawn. The page fades the scene in over the model's still, and a
 * stone that is bare for the fade's first frames would let the still's paper pale and come back.
 */
function publish(w: Work): void {
  useChooser.setState({
    staged: w.entries.map((e) => e.index),
    shown: w.stands ? (w.target?.index ?? -1) : -1,
  });
}

/**
 * Another model is asked for. It keeps the place it has if it is still on the row; else it gets
 * the place next to the last paper in sight on the side its name lies, and papers that have not
 * come into sight yet give theirs up, so the row never has a gap for the eye to cross. The paper
 * in the hand is let go.
 */
function ask(w: Work, index: number, model: Model, f: ViewFrame): void {
  const was = w.target;
  const after = was ? index > was.index : true;
  const seen = (e: Entry): boolean =>
    Math.abs(e.place - w.pos) < CHOOSER.swapGoneAt && w.slots.get(e.index)?.group?.visible === true;
  let entry = w.entries.find((e) => e.index === index);
  // The last paper in sight on that side, or where the eye is.
  let edge = Math.round(w.pos);
  let any = false;
  for (const e of w.entries) {
    if (e === entry || !seen(e)) continue;
    edge = any ? (after ? Math.max(edge, e.place) : Math.min(edge, e.place)) : e.place;
    any = true;
  }
  for (let i = w.entries.length - 1; i >= 0; i--) {
    const e = w.entries[i]!;
    if (e === entry || seen(e)) continue;
    const gone = w.slots.get(e.index)?.group;
    if (gone) gone.visible = false;
    w.entries.splice(i, 1);
  }
  if (entry && !seen(entry) && was) entry.place = edge + (after ? 1 : -1);
  if (!entry) {
    entry = {
      index,
      model,
      place: was ? edge + (after ? 1 : -1) : 0,
      fit: null,
      q: new Quaternion(),
      qTo: new Quaternion(),
      lift: 0,
      pose: newPose(),
      hidden: false,
    };
    w.entries.push(entry);
  }
  if (was) {
    // Until the paper asked for can be drawn the eye makes for the last one in sight, and its
    // view passes into the new way from where it is, without a jump.
    w.goal = any ? edge : w.pos;
    copyPose(w.kept, w.drawn);
    w.keptFor = 0;
  }
  if (was && reducedMotion()) {
    // A plain fade: the paper in sight goes, the stone stands alone, the next paper comes.
    crossFade(f.gl, f.scene, f.camera, CHOOSER.swapFadeMs);
    for (const e of w.entries) e.hidden = e !== entry;
    w.fade = CHOOSER.swapFadeMs;
  }
  if (was) {
    // Carried off as it lies in the hand, it is put down flat again on the way.
    was.qTo.identity();
  } else {
    w.pos = w.goal = entry.place;
  }
  w.target = entry;
  w.vx = w.vy = 0;
  hand.spinX = hand.spinY = 0;
  hand.down = false;
  publish(w);
}

/** Moves `w.pos` toward `w.goal` without overshoot, as a hand slows into a place. */
function travel(w: Work, ms: number): void {
  if (w.pos === w.goal && w.vel === 0) return;
  // A critically damped spring, stepped exactly (Game Programming Gems 4, 1.10).
  const omega = 2 / (CHOOSER.swapMs + (CHOOSER.swapUnlikeMs - CHOOSER.swapMs) * w.unlike);
  const x = omega * ms;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = w.pos - w.goal;
  const temp = (w.vel + omega * change) * ms;
  w.vel = (w.vel - omega * temp) * decay;
  w.pos = w.goal + (change + temp) * decay;
  // A spring never arrives. Near its place the eye keeps a least pace, and so is there in time.
  const left = w.goal - w.pos;
  if (Math.abs(left) < CHOOSER.swapEndAt) {
    const pace = CHOOSER.swapEndPace * ms;
    if (Math.abs(left) <= pace) {
      w.pos = w.goal;
      w.vel = 0;
    } else if (Math.abs(w.pos - (change + w.goal)) < pace) {
      w.pos = change + w.goal + Math.sign(left) * pace;
    }
  }
}

/** One frame: the row, the hand's turn, the papers' places, and where the picture is seen from. */
function aim(w: Work, f: ViewFrame, take: TakePassage): CameraPose | null {
  const { models, want } = useChooser.getState();
  const ms = Math.min(100, f.dtMs);
  tickPassage(f.dtMs);
  const wanted = models[want];
  if (wanted && w.target?.index !== want) ask(w, want, wanted, f);
  const target = w.target;
  if (!target) return null;
  const { width, height } = f.size;
  const now = performance.now();

  // Come to in a passage: the paper is the one that was in sight, drawn from its first frame here,
  // and the eye glides from where it stood. Else the view opens at rest: the scene fades in over
  // the model's still, which lies in the same place.
  const passing = passageOf(target.model);
  take(target.model, target.model.steps.length);

  // The eye sets out for the paper asked for once that paper can be drawn.
  const ready = passing || w.slots.get(target.index)?.up === true;
  if (reducedMotion()) {
    if (w.fade > 0) w.fade = Math.max(0, w.fade - ms);
    if (ready && w.fade === 0 && (w.pos !== target.place || target.hidden)) {
      // The stone alone gives way to the next paper, seen from its own place.
      crossFade(f.gl, f.scene, f.camera, CHOOSER.swapFadeMs);
      target.hidden = false;
      w.pos = w.goal = target.place;
      w.vel = 0;
    }
  } else {
    if (ready) w.goal = target.place;
    travel(w, ms);
  }
  const arrived = w.pos === target.place;

  // Papers out of sight leave the stage.
  let dropped = false;
  for (let i = w.entries.length - 1; i >= 0; i--) {
    const e = w.entries[i]!;
    if (e !== target && Math.abs(e.place - w.pos) >= 1 && (ready || reducedMotion())) {
      if (!reducedMotion() || arrived) {
        const gone = w.slots.get(e.index)?.group;
        if (gone) gone.visible = false;
        w.entries.splice(i, 1);
        dropped = true;
      }
    }
  }
  if (dropped) publish(w);

  let changed = false;
  const key = `${width}:${height}:${cameraInset.top}:${cameraInset.bottom}:${cameraInset.left}:${cameraInset.right}:${eye.fov}`;
  for (const e of w.entries) {
    if (e.fit?.key === key) continue;
    e.fit = fitOf(e.model, width, height, key);
    changed = true;
  }
  const fit = target.fit!;

  // The hand's turns since the last frame, and a little weight once it has let go.
  let sx = hand.spinX;
  let sy = hand.spinY;
  hand.spinX = hand.spinY = 0;
  if (!reducedMotion() && ms > 0) {
    if (hand.held) {
      w.vx += (clamp(sx / ms, -CHOOSER.glideMax, CHOOSER.glideMax) - w.vx) * 0.4;
      w.vy += (clamp(sy / ms, -CHOOSER.glideMax, CHOOSER.glideMax) - w.vy) * 0.4;
    } else if (Math.abs(w.vx) + Math.abs(w.vy) > 0.004) {
      sx += w.vx * ms;
      sy += w.vy * ms;
      const keep = Math.exp(-ms / CHOOSER.glideMs);
      w.vx *= keep;
      w.vy *= keep;
      hand.at = now;
    } else w.vx = w.vy = 0;
  } else w.vx = w.vy = 0;
  if (sx) target.qTo.premultiply(w.turn.setFromAxisAngle(fit.up, sx * DEG));
  if (sy) target.qTo.premultiply(w.turn.setFromAxisAngle(fit.right, sy * DEG));

  // Let go for a while, or asked to: the paper eases back to rest.
  const idle = !hand.held && !reducedMotion() && now - hand.at > CHOOSER.restAfterMs;
  if (idle || hand.down) {
    const share = hand.down && reducedMotion() ? 1 : 1 - Math.exp(-ms / CHOOSER.restMs);
    target.qTo.slerp(IDENTITY, share);
    if (target.qTo.angleTo(IDENTITY) < 2e-4) {
      target.qTo.identity();
      hand.down = false;
    }
  }
  let turning = false;
  for (const e of w.entries) {
    if (e.q.equals(e.qTo)) continue;
    // A paper carried off is laid flat as fast as it goes.
    const tau = e === target ? CHOOSER.followMs : CHOOSER.swapMs / 2;
    e.q.slerp(e.qTo, 1 - Math.exp(-ms / tau));
    if (e.q.angleTo(e.qTo) < 2e-4) e.q.copy(e.qTo);
    else turning = true;
  }
  const turned = target.q.angleTo(IDENTITY);

  // Picked up, the paper rises to the one height at which every turn clears the stone, and stays
  // there until it is put down. One that is carried off is laid down on the way.
  let liftTo = 0;
  if (hand.held || turned > 0.01) liftTo = fit.hold;
  else if (hand.over && !reducedMotion() && arrived) liftTo = CHOOSER.hoverMeters;
  let lifting = false;
  for (const en of w.entries) {
    const to = en === target ? liftTo : 0;
    const tau = to > en.lift ? CHOOSER.liftUpMs : CHOOSER.liftDownMs;
    en.lift += (to - en.lift) * (1 - Math.exp(-ms / tau));
    if (Math.abs(to - en.lift) < 1e-5) en.lift = to;
    else lifting = true;
    // The view goes up with the paper and does nothing else: no turn moves the eye.
    copyPose(en.pose, en.fit!.rest);
    en.pose.target[1] += eyeRise(en.fit!, en.lift);
  }

  // The eye's place on the row lies between two papers: its view is between theirs.
  let before: Entry | null = null;
  let after: Entry | null = null;
  for (const en of w.entries) {
    if (en.place <= w.pos && (!before || en.place > before.place)) before = en;
    if (en.place >= w.pos && (!after || en.place < after.place)) after = en;
  }
  const from = before ?? after ?? target;
  const to = after ?? before ?? target;
  const span = to.place - from.place;
  const along = span > 0 ? (w.pos - from.place) / span : 0;
  lerpPose(from.pose, to.pose, smoother(along), w.pose);
  // After a new name on the way, the view passes from where it was into the new way.
  if (w.keptFor < 1) {
    w.keptFor = reducedMotion() ? 1 : Math.min(1, w.keptFor + ms / CHOOSER.swapMs);
    if (w.keptFor < 1) lerpPose(w.kept, w.pose, smoother(w.keptFor), w.pose);
  }
  copyPose(w.drawn, w.pose);
  // Between a view from above and one from low down the way takes longer.
  w.unlike = Math.min(1, Math.abs(from.pose.elevation - to.pose.elevation) / CHOOSER.swapUnlikeDeg);

  // Each paper lies its own way along the row from the eye's place, carried a little over the
  // stone while it is on its way, and laid down as the eye reaches it.
  const az = w.pose.azimuth * DEG;
  w.right.set(Math.cos(az), 0, -Math.sin(az));
  const step =
    2 *
    Math.tan((eye.fov * DEG) / 2) *
    (width / Math.max(1, height)) *
    w.pose.distance *
    CHOOSER.swapGap;
  // The light of held paper goes by the paper nearest the eye: how far that one is off the stone.
  // It is kept from frame to frame and eased, so no change of model or of hand shows as a step
  // of light; with no paper in sight it stays as it was.
  let near = Infinity;
  for (const en of w.entries) {
    const group = w.slots.get(en.index)?.group;
    if (!group) continue;
    const off = en.place - w.pos;
    const far = Math.abs(off);
    const up = w.slots.get(en.index)!.up || (passing && en === target);
    group.visible = up && far < 1 && !en.hidden;
    if (!group.visible) continue;
    if (!w.stands) {
      // Drawn in this very frame, before the page can answer.
      w.stands = true;
      publish(w);
    }
    const carried = CHOOSER.liftMeters * smoother(Math.min(1, far / CHOOSER.swapLiftBy));
    const raised = Math.max(en.lift, carried);
    if (far < near) {
      near = far;
      w.heldTo = raised;
    }
    const c = en.fit!.center;
    w.v.copy(c).applyQuaternion(en.q);
    if (en === target) {
      const at = hand.place;
      hand.placeOf = en.model;
      at.q[0] = en.q.x;
      at.q[1] = en.q.y;
      at.q[2] = en.q.z;
      at.q[3] = en.q.w;
      at.center[0] = c.x;
      at.center[1] = c.y;
      at.center[2] = c.z;
      at.off[0] = w.right.x * off * step;
      at.off[1] = raised;
      at.off[2] = w.right.z * off * step;
    }
    group.quaternion.copy(en.q);
    group.position.set(
      c.x - w.v.x + w.right.x * off * step,
      c.y - w.v.y + raised,
      c.z - w.v.z + w.right.z * off * step,
    );
  }
  w.held +=
    (w.heldTo - w.held) *
    (reducedMotion() ? 1 : 1 - Math.exp(-Math.min(ms, CHOOSER.heldStepMs) / CHOOSER.heldMs));
  if (Math.abs(w.heldTo - w.held) < CHOOSER.heldEndMeters) w.held = w.heldTo;
  const held = w.held;
  hand.light = Math.min(1, held / CHOOSER.liftMeters);
  setPaperHeld(hand.light, CHOOSER.heldOpen, CHOOSER.heldFill);
  // Paper in the hand can stand higher than the sun's shadow map sees: it is asked to see more.
  setSunRise(held > CHOOSER.hoverMeters ? CHOOSER.shadowRiseMeters : 0);

  // What a way into the fold starts from: the paper down and still, the eye at rest on it.
  hand.rests = arrived && !passing && turned === 0 && target.lift === 0 && !hand.held && ready;

  const gliding = w.vx !== 0 || w.vy !== 0;
  const waits = turned > 0 && !reducedMotion();
  w.moving =
    turning ||
    !arrived ||
    w.fade > 0 ||
    hand.held ||
    lifting ||
    w.held !== w.heldTo ||
    gliding ||
    waits ||
    passing ||
    hand.down;
  w.changed = changed;
  hand.turned = turned / DEG;
  if (w.moving) keepDrawing();
  return w.pose;
}

/** Once the eye is in its place: the model's box in the picture, where it may have moved. */
function settle(w: Work, { size }: ViewFrame): void {
  const { target } = w;
  if (!target?.fit || !(w.moving || w.changed || givesRoom())) return;
  const group = w.slots.get(target.index)?.group;
  if (group) measure(w, target.fit, group, size.width, size.height);
}

function setSlot(w: Work, index: number, slot: Slot, group: Group | null): void {
  slot.group = group;
  w.slots.set(index, slot);
}

function dropSlot(w: Work, index: number, slot: Slot): void {
  if (w.slots.get(index) === slot) w.slots.delete(index);
  slot.group = null;
  slot.up = false;
}

function markUp(slot: Slot): void {
  if (slot.up) return;
  slot.up = true;
  // The frame after this one shows it.
  keepDrawing();
}

/** Runs once the paper beside it has written its buffers, later in the same frame. */
function Up({ slot }: { slot: Slot }) {
  useFrame(() => markUp(slot), -0.9);
  return null;
}

interface PaperSlotProps {
  index: number;
  model: Model;
  work: Work;
}

/** A finished model's paper, out of sight until the view gives it the stone. */
function PaperSlot({ index, model, work }: PaperSlotProps) {
  const group = useRef<Group>(null);
  const slot = useMemo<Slot>(() => ({ group: null, up: false }), []);
  useLayoutEffect(() => {
    setSlot(work, index, slot, group.current);
    return () => dropSlot(work, index, slot);
  }, [work, index, slot]);
  const n = model.steps.length;
  // The paper a passage ends on is drawn from the passage until it rests.
  const [came] = useState(() => passageOf(model));
  const playhead = useMemo(() => () => (came && passageOf(model) ? shownP() : n), [came, model, n]);
  return (
    <group ref={group} visible={false}>
      <Suspense fallback={null}>
        <PaperMesh model={model} playhead={playhead} still={!came} />
        <Up slot={slot} />
      </Suspense>
    </group>
  );
}

/**
 * The chooser's part of the scene: the papers on the stage and the view. A change of model is a
 * move along a row: the paper in the hand is carried off to one side as the next is brought from
 * the other and laid down, and the eye travels from the one's view to the other's. The eye does
 * not set out until the next paper can be drawn, so the stone is never empty.
 */
export function ChooserScene() {
  const models = useChooser((s) => s.models);
  const want = useChooser((s) => s.want);
  const staged = useChooser((s) => s.staged);
  const work = useMemo(() => makeWork(), []);
  useLayoutEffect(
    () =>
      showView(
        withPassage({ aim: (f, take) => aim(work, f, take), settle: (f) => settle(work, f) }),
      ),
    [work],
  );
  const indices = staged.includes(want) ? staged : [...staged, want];
  return (
    <>
      {indices.map((i) => {
        const model = models[i];
        return model ? (
          <PaperSlot key={`${i}:${model.id}`} index={i} model={model} work={work} />
        ) : null;
      })}
    </>
  );
}
