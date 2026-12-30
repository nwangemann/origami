// How close the eye may come to what is drawn. The camera's near distance follows the room
// round the eye, so the picture is never cut open, and the visitor's eye keeps above the stone.
import { CAMERA_MIN_ELEVATION_DEG } from '../engine/constants.ts';
import type { FramingPoints } from '../engine/motion/framing.ts';
import { CAMERA } from './view.ts';
import { ROCK, ROCKS, SLAB } from './garden/numbers.ts';

const DEG = Math.PI / 180;

/**
 * How far the corner of the near rectangle lies from the eye, as a multiple of the near distance:
 * a sphere of that radius round the eye holds everything the near plane cuts away.
 */
export const nearReach = (fovDeg: number, aspect: number): number => {
  const t = Math.tan((fovDeg / 2) * DEG);
  return Math.hypot(1, t, t * aspect);
};

/** The radius each rock is surely inside, round its foot on the gravel. */
const ROCK_REACH = ROCKS.map(
  (r) => Math.max(r.radius * r.aspect, r.height) * (1 + ROCK.noiseAmplitude),
);

const outside = (v: number, lo: number, hi: number): number => Math.max(lo - v, 0, v - hi);

/**
 * The free room round the eye at (x, y, z), meters: its distance to the gravel, the slab, a rock
 * or the box the paper stays inside during the step, whichever is least; 0 inside one of them.
 * The slab and the paper are taken as their boxes, so the room is never overstated.
 */
export function eyeRoom(x: number, y: number, z: number, paper: FramingPoints | null): number {
  let room = Math.max(0, y + SLAB.height);
  room = Math.min(
    room,
    Math.hypot(
      outside(x, -SLAB.width / 2, SLAB.width / 2),
      outside(y, -SLAB.height, 0),
      outside(z, -SLAB.depth / 2, SLAB.depth / 2),
    ),
  );
  for (let i = 0; i < ROCKS.length; i++) {
    const [rx, rz] = ROCKS[i]!.at;
    room = Math.min(room, Math.hypot(x - rx, y + SLAB.height, z - rz) - ROCK_REACH[i]!);
  }
  if (paper) {
    const { min, max } = paper;
    room = Math.min(
      room,
      Math.hypot(
        outside(x, min[0], max[0]),
        outside(y, min[1], max[1]),
        outside(z, min[2], max[2]),
      ),
    );
  }
  return Math.max(0, room);
}

/** The near distance for that much room: as far as today's wherever there is room for it. */
export const nearFor = (room: number, reach: number): number =>
  Math.min(CAMERA.near, Math.max(CAMERA.nearMin, room / reach));

/**
 * How high the tops of the rocks beside the slab stand above the slab's top, meters: with the
 * eye's room added, the height the visitor's eye keeps above, so that it clears the slab and them.
 */
export const EYE_FLOOR = Math.max(
  0,
  ...ROCKS.filter((r) => Math.hypot(r.at[0], r.at[1]) < CAMERA.eyeFloorWithin).map(
    (r) => r.height - SLAB.height,
  ),
);

/**
 * How many times farther from the middle of the paper's foot the side or top of its column lies
 * than the eye at (x, y, z): over 1 for an eye inside. The column is the box the paper stays
 * inside, grown by `room`, and all that lies under it.
 */
export function columnScale(
  x: number,
  y: number,
  z: number,
  paper: FramingPoints,
  room: number,
): number {
  const { min, max } = paper;
  const ex = Math.abs(x - (min[0] + max[0]) / 2);
  const ey = y - min[1];
  const ez = Math.abs(z - (min[2] + max[2]) / 2);
  return Math.min(
    ex === 0 ? Infinity : ((max[0] - min[0]) / 2 + room) / ex,
    ez === 0 ? Infinity : ((max[2] - min[2]) / 2 + room) / ez,
    ey > 0 ? (max[1] - min[1] + room) / ey : Infinity,
  );
}

/**
 * The least distance from `target` at which an eye may be turned all the way round, down to the
 * orbit's lowest angle, without entering the paper's column: how far its farthest corner within
 * that angle lies. 0 when the whole column lies under `height`, where the eye never goes.
 */
export function turnRoom(
  target: readonly [number, number, number],
  paper: FramingPoints,
  room: number,
  height: number,
): number {
  const { min, max } = paper;
  const top = max[1] + room;
  const up = top - target[1];
  if (top <= height || up <= 0) return 0;
  const side = Math.hypot(
    Math.max(max[0] + room - target[0], target[0] - min[0] + room),
    Math.max(max[2] + room - target[2], target[2] - min[2] + room),
  );
  return Math.hypot(Math.min(side, up / Math.tan(CAMERA_MIN_ELEVATION_DEG * DEG)), up);
}

/**
 * Moves an eye at `eye` (x, y, z, changed in place) out of where it may not be, and says whether
 * it moved. Out of the paper's column first (unless `paper` is null), along the line from the
 * middle of the paper's foot through the eye. Then up to `height`. Both moves start from nothing
 * as the eye arrives, so a view turned or lowered into the paper or the stone slides along it and
 * never jumps.
 */
export function keepOut(
  eye: [number, number, number],
  paper: FramingPoints | null,
  room: number,
  height: number,
): boolean {
  let moved = false;
  if (paper) {
    const out = columnScale(eye[0], eye[1], eye[2], paper, room);
    if (out > 1 && Number.isFinite(out)) {
      const { min, max } = paper;
      const cx = (min[0] + max[0]) / 2;
      const cz = (min[2] + max[2]) / 2;
      eye[0] = cx + (eye[0] - cx) * out;
      eye[1] = min[1] + (eye[1] - min[1]) * out;
      eye[2] = cz + (eye[2] - cz) * out;
      moved = true;
    }
  }
  if (eye[1] < height) {
    eye[1] = height;
    moved = true;
  }
  return moved;
}
