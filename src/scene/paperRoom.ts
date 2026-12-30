// Room for the paper while a passage runs (`src/state/passage.ts`). The eye travels between two
// views that were each fitted to a paper at rest; on the way the paper passes through states
// that are wider or taller than either (a sheet turned over, a fold swung open, a model that
// stands up). Each frame the eye is held back just as far as the paper as drawn needs to lie
// inside the picture; when the paper needs less it stays a moment, then is eased in. The eye goes back
// as fast as the paper grows, so the paper stays inside the edge (but for a few frames now and then,
// mostly in a hurried passage); it comes in slowly, so the paper does not grow and shrink in the same moment.
import type { CameraPose } from '../engine/motion/framing.ts';
import { paperNow } from '../state/paperNow.ts';
import { motionPoints } from '../engine/motion/framing.ts';
import { bloomCorners } from '../engine/motion/bloom.ts';
import { passageBlooms, passageFrame, passageOf, passageTo, shownP } from '../state/passage.ts';
import { PASSAGE } from '../design/pages.ts';
import { atEndOf } from '../state/visit.ts';
import { paperBloomOf } from './paper/sharedMesh.ts';

const DEG = Math.PI / 180;

/** How much further back than its pose the eye stands, a factor of the distance, 1 or more. */
let back = 1;
let last = 0;
/** When the eye last had to go further back, ms: it stays there a moment before it comes in. */
let held = 0;
/** How far the eye stands for the folds that come next, meters, eased toward what they need. */
let lead = 0;
let mid = 0;
/** Where the eye stands, meters from its target; 0 while it stands where its pose says. */
let far = 0;

/**
 * Called by the view that writes the eye, with the pose it is about to write: the pose's
 * distance grows by what the paper needs. `fov` is the lens's, degrees; `size` the picture's.
 */
export function makeRoom(
  pose: CameraPose,
  fov: number,
  size: { width: number; height: number },
): void {
  const now = performance.now();
  const dt = Math.min(PASSAGE.roomStepMs, passageFrame(Math.max(0, now - last)));
  last = now;
  const passing = passageOf();
  const p = paperNow.positions;
  if (!p || (!passing && back === 1)) {
    back = 1;
    lead = mid = far = 0;
    return;
  }
  const w = Math.max(1, size.width);
  const h = Math.max(1, size.height);
  const m = PASSAGE.roomMargin * Math.min(w, h);
  const t = Math.tan((fov * DEG) / 2);
  const ta = t * (w / h);
  // The room's edges, from the picture's middle, in units of half the picture. It is the whole
  // picture and not the part the page leaves free: that part changes in one frame where one
  // page takes over from the other, and the eye would lurch to follow it.
  const xl = -1 + (2 * m) / w;
  const xr = 1 - (2 * m) / w;
  const yt = 1 - (2 * m) / h;
  const yb = -1 + (2 * m) / h;
  // The eye's own axes: forward to the target, right and up in the picture.
  const az = pose.azimuth * DEG;
  const el = pose.elevation * DEG;
  const fx = -Math.sin(az) * Math.cos(el);
  const fy = -Math.sin(el);
  const fz = -Math.cos(az) * Math.cos(el);
  const rx = Math.cos(az);
  const rz = -Math.sin(az);
  const ux = -rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy;
  const [tx, ty, tz] = pose.target;
  /** How far back the eye must stand for a point to lie in the room, at most `most` so far. */
  const needOf = (most: number, px: number, py: number, pz: number): number => {
    const x = px - tx;
    const y = py - ty;
    const z = pz - tz;
    const along = x * fx + y * fy + z * fz;
    const across = x * rx + z * rz;
    const up = x * ux + y * uy + z * uz;
    return Math.max(
      most,
      (across > 0 ? across / (xr * ta) : across / (xl * ta)) - along,
      (up > 0 ? up / (yt * t) : up / (yb * t)) - along,
    );
  };
  // The paper as drawn: what the eye must give it this very frame.
  let need = 0;
  for (let j = 0; j < paperNow.count; j += 3) need = needOf(need, p[j]!, p[j + 1]!, p[j + 2]!);
  // The paper over the folds it passes next: the eye sets out for that ahead of it, eased, so
  // that it has gone back before a fold needs it and does not lurch when one does.
  const to = passageTo();
  let ahead = 0;
  if (to) {
    const at = shownP();
    const soon = shownP(PASSAGE.roomAheadMs);
    const n = to.model.steps.length;
    const bloom = passageBlooms(to.model) ? paperBloomOf(to.model) : null;
    // In a bloom the paper passes no step: its own corners over that time.
    if (bloom) {
      for (let k = 0; k <= PASSAGE.roomLooks; k++) {
        const share = 1 - (at + ((soon - at) * k) / PASSAGE.roomLooks) / n;
        const q = bloomCorners(bloom.rig, share);
        for (let j = 0; j < q.length; j += 3) ahead = needOf(ahead, q[j]!, q[j + 1]!, q[j + 2]!);
      }
    }
    const first = bloom ? n : Math.max(0, Math.floor(Math.min(at, soon)));
    const end = Math.min(n, Math.ceil(Math.max(at, soon)));
    for (let k = first; k < end; k++) {
      const q = motionPoints(to.model, k).points;
      for (let j = 0; j < q.length; j += 3) ahead = needOf(ahead, q[j]!, q[j + 1]!, q[j + 2]!);
    }
  }
  // All of it in meters from the eye's target, not as a share of the pose's distance: a pose
  // that comes nearer then changes nothing in what the paper needs.
  const own = pose.distance;
  if (lead === 0) lead = mid = own;
  // Two eases one after the other: the eye sets out without a start.
  const k = Math.exp(-dt / PASSAGE.roomLeadMs);
  mid = ahead > mid ? ahead + (mid - ahead) * k : ahead;
  lead = mid > lead ? mid + (lead - mid) * k : mid;
  // Once the passage is over the view's own fit rules again: the rest is given back, eased.
  const goal = passing ? Math.max(own, need, lead) : own;
  if (goal >= far) {
    far = goal;
    held = now;
  } else if (now - held >= PASSAGE.roomHoldMs) {
    far = goal + (far - goal) * Math.exp(-dt / PASSAGE.roomEaseMs);
    if (far - goal < PASSAGE.roomEnd * goal) far = goal;
  }
  back = far / Math.max(own, 1e-6);
  pose.distance = far;
  if (import.meta.env.DEV) {
    // Development handle for scripts that measure the paper's box in the picture as drawn.
    const dist = pose.distance;
    let left = Infinity;
    let bottom = Infinity;
    let right = -Infinity;
    let top = -Infinity;
    for (let j = 0; j < paperNow.count; j += 3) {
      const x = p[j]! - tx;
      const y = p[j + 1]! - ty;
      const z = p[j + 2]! - tz;
      const depth = dist + x * fx + y * fy + z * fz;
      if (depth <= 0) continue;
      const sx = (x * rx + z * rz) / (depth * ta);
      const sy = (x * ux + y * uy + z * uz) / (depth * t);
      left = Math.min(left, sx);
      right = Math.max(right, sx);
      top = Math.max(top, sy);
      bottom = Math.min(bottom, sy);
    }
    Object.assign(window, {
      __paperBox: {
        at: now,
        back: far,
        passing,
        hard: need > Math.max(own, lead),
        box: [(left + 1) / 2, (1 - top) / 2, (right + 1) / 2, (1 - bottom) / 2],
        free: [(xl + 1) / 2, (1 - yt) / 2, (xr + 1) / 2, (1 - yb) / 2],
      },
    });
  }
}

// A view that takes a passage starts from the eye as it stood, room and all: none is owed.
atEndOf('view', () => {
  back = 1;
  lead = mid = far = 0;
});

/** Whether the eye still stands back for the paper: the view keeps drawing until it does not. */
export const givesRoom = (): boolean => back !== 1;
