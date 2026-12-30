// The drifting petals and the flourish's burst. Every petal's path is
// a closed-form function of time evaluated in the vertex shader: the CPU writes each petal's
// constants once, and a frame only advances one time uniform. A petal drifts on the wind, is
// displaced by a curl-noise field (divergence-free, so the petals swirl without bunching), and
// tumbles about its own axis; a few land flat on the gravel and fade.
import {
  BufferAttribute,
  Color,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { GRAVEL, PETAL_FALL, PETALS, ROCKS, SLAB, TREE } from './numbers.ts';
import { PETAL_BURST } from '../../design/pages.ts';
import { SUN_OFFSET } from '../view.ts';
import { slabShade } from './materials.ts';
import { MARK_PLACE, markPlaceUniforms } from './mark.ts';
import { lerp, rng } from './noise.ts';
import { PETAL_FRAGMENT } from './petalFragment.ts';

/** The time every petal reads, seconds; advanced by the scene each frame (not with reduced motion). */
export interface PetalClock {
  value: number;
}

/** The burst's start, clock s, while there is none: so long ago that it is over. */
export const NO_BURST = -1e6;

/** A small cupped petal: three columns of vertices across, the middle one raised by the cup. */
function petalQuad(geo: InstancedBufferGeometry): void {
  const w = PETALS.width;
  const l = PETALS.length;
  const xs = [-w / 2, 0, w / 2];
  const pos: number[] = [];
  const uv: number[] = [];
  for (const y of [-l / 2, l / 2]) {
    for (const x of xs) {
      const c = 1 - ((2 * x) / w) ** 2;
      pos.push(x, y, PETALS.cup * c);
      uv.push(x / w + 0.5, y / l + 0.5);
    }
  }
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geo.setIndex([0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4]);
}

/** The furthest a drawn petal reaches from its middle, meters, whichever way it is turned. */
const PETAL_REACH = Math.hypot(PETALS.length, PETALS.width) / 2;

/** A random unit vector. */
function randomAxis(rand: () => number, out: Vector3): Vector3 {
  const y = rand() * 2 - 1;
  const a = rand() * Math.PI * 2;
  const s = Math.sqrt(1 - y * y);
  return out.set(s * Math.cos(a), y, s * Math.sin(a));
}

interface PetalArrays {
  spawn: Float32Array;
  cycle: Float32Array;
  drift: Float32Array;
  spin: Float32Array;
  seed: Float32Array;
}

function arrays(n: number): PetalArrays {
  return {
    spawn: new Float32Array(n * 3),
    cycle: new Float32Array(n * 4),
    drift: new Float32Array(n * 4),
    spin: new Float32Array(n * 4),
    seed: new Float32Array(n),
  };
}

function geometryFrom(a: PetalArrays, n: number): InstancedBufferGeometry {
  const geo = new InstancedBufferGeometry();
  petalQuad(geo);
  geo.setAttribute('aSpawn', new InstancedBufferAttribute(a.spawn, 3));
  geo.setAttribute('aCycle', new InstancedBufferAttribute(a.cycle, 4));
  geo.setAttribute('aDrift', new InstancedBufferAttribute(a.drift, 4));
  geo.setAttribute('aSpin', new InstancedBufferAttribute(a.spin, 4));
  geo.setAttribute('aSeed', new InstancedBufferAttribute(a.seed, 1));
  geo.instanceCount = n;
  return geo;
}

/** The golden ratio's fraction: its multiples, modulo 1, spread evenly however many there are. */
const GOLDEN = 0.618034;

/** The gravel's top, world y. */
const GROUND_Y = -SLAB.height;

/**
 * The garden's petals, starting from blossom clump centers (the tree's own coordinates).
 * The first `PETALS.landers` are the ones that come down on the gravel.
 */
export function makePetalGeometry(centers: Float32Array, count: number = PETALS.count) {
  const rand = rng(TREE.seed + 2);
  const a = arrays(count);
  const wind = new Vector3(...PETALS.windDir).normalize();
  const axis = new Vector3();
  const discs = centers.length / 3;
  for (let i = 0; i < count; i++) {
    const d = Math.floor(rand() * discs);
    const sx = TREE.at[0] + centers[d * 3]!;
    const sy = GROUND_Y + centers[d * 3 + 1]!;
    const sz = TREE.at[1] + centers[d * 3 + 2]!;
    a.spawn.set([sx, sy, sz], i * 3);
    const lands = i < PETALS.landers;
    const height = sy - (GROUND_Y + PETALS.groundLift);
    let period: number;
    let fall: number;
    if (lands) {
      fall = lerp(PETALS.landFall[0], PETALS.landFall[1], rand());
      period = height / fall + PETALS.lieS + lerp(PETALS.restS[0], PETALS.restS[1], rand());
    } else {
      period = lerp(PETALS.period[0], PETALS.period[1], rand());
      // Never closer to the gravel than the floor, with room for the curl's swing.
      const room = sy - (GROUND_Y + PETALS.airFloor) - PETALS.curlAmplitude;
      fall = Math.max(0, Math.min(PETALS.airFall * rand(), room / period));
    }
    a.cycle.set([period, rand() * period, fall, lands ? 1 : 0], i * 4);
    const speed = lerp(PETALS.windSpeed[0], PETALS.windSpeed[1], rand());
    const size = lerp(PETALS.sizeJitter[0], PETALS.sizeJitter[1], rand());
    a.drift.set([wind.x * speed, wind.y * speed, wind.z * speed, size], i * 4);
    randomAxis(rand, axis);
    a.spin.set([axis.x, axis.y, axis.z, lerp(PETALS.tumble[0], PETALS.tumble[1], rand())], i * 4);
    a.seed[i] = rand();
  }
  return geometryFrom(a, count);
}

/**
 * The flourish's petals in view units: `aSpawn` is (screen x, −1..1 across, clearance over the model's
 * skyline in half view heights, length on screen in CSS pixels), `aDrift` the screen speed and a
 * real size; `aCycle` is (life, delay, 0, 0). The shader places them with the camera basis and the
 * skyline it is given.
 */
export function makeBurstGeometry() {
  const B = PETAL_BURST;
  const n = B.count;
  const rand = rng(TREE.seed + 3);
  const a = arrays(n);
  const axis = new Vector3();
  for (let i = 0; i < n; i++) {
    a.spawn.set(
      [
        lerp(B.fromX[0], B.fromX[1], rand()),
        // Golden-ratio steps: petals that follow one another fly at different heights.
        lerp(B.clear[0], B.clear[1], (0.5 + i * GOLDEN) % 1),
        lerp(B.lengthPx[0], B.lengthPx[1], rand()),
      ],
      i * 3,
    );
    // Spread the starts evenly over the stagger, each a little off its slot.
    const delay = ((i + B.stray * rand()) / n) * B.staggerS;
    a.cycle.set([B.lifeS, delay, 0, 0], i * 4);
    const size = B.sizeScale * lerp(PETALS.sizeJitter[0], PETALS.sizeJitter[1], rand());
    a.drift.set([lerp(B.speed[0], B.speed[1], rand()), 0, 0, size], i * 4);
    randomAxis(rand, axis);
    a.spin.set([axis.x, axis.y, axis.z, lerp(B.tumble[0], B.tumble[1], rand())], i * 4);
    a.seed[i] = rand();
  }
  return geometryFrom(a, n);
}

/**
 * The finished model's skyline as the camera sees it, for the flourish's petals to pass over:
 * `out[k]` is the least slope (rise over horizontal distance from the camera) at screen x
 * −span..span that clears every point of the paper. It is the upper convex hull of the points, so
 * it covers every edge between them and has no dips, carried down to either side of each corner at
 * `PETAL_BURST.slope`. `cam` is the camera, `f` the horizontal way to the model's center and `r`
 * half the view's width there, as the petals' shader has them.
 */
export function writeSkyline(
  out: number[],
  points: ArrayLike<number>,
  cam: Vector3,
  f: Vector3,
  r: Vector3,
): void {
  const B = PETAL_BURST;
  const dist = f.length();
  const seen: [number, number][] = [];
  for (let i = 0; i < points.length; i += 3) {
    const dx = points[i]! - cam.x;
    const dz = points[i + 2]! - cam.z;
    const ahead = (dx * f.x + dz * f.z) / (dist * dist);
    if (ahead <= 0) continue;
    const x = (dx * r.x + dz * r.z) / r.lengthSq() / ahead;
    seen.push([x, (points[i + 1]! - cam.y) / (ahead * dist)]);
  }
  const hull: [number, number][] = [];
  for (const p of seen.toSorted((a, b) => a[0] - b[0] || a[1] - b[1])) {
    while (hull.length > 1) {
      const [ax, ay] = hull.at(-2)!;
      const [bx, by] = hull.at(-1)!;
      if ((bx - ax) * (p[1] - ay) < (by - ay) * (p[0] - ax)) break;
      hull.pop();
    }
    hull.push(p);
  }
  // `slope` is as seen on screen: one screen unit across is |r| / |f| in slopes.
  const fall = (B.slope * r.length()) / dist;
  const step = (2 * B.span) / (B.columns - 1);
  for (let k = 0; k < B.columns; k++) {
    const x = k * step - B.span;
    let top = Number.NEGATIVE_INFINITY;
    hull.forEach(([hx, hy], i) => {
      // Level for a column to either side, so a corner between two columns is covered whole.
      const away = Math.max(0, Math.abs(x - hx) - step);
      top = Math.max(top, hy - fall * (Math.hypot(away, B.round) - B.round));
      const next = hull[i + 1];
      if (next && x >= hx && x < next[0])
        top = Math.max(top, lerp(hy, next[1], (x - hx) / (next[0] - hx)));
    });
    out[k] = top;
  }
}

/** Whether (x, z) lies inside the polygon `poly`. */
function inside(poly: Vector2[], x: number, z: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > z !== b.y > z && x < ((b.x - a.x) * (z - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/**
 * The fallen petals (`PETAL_FALL`): the hand-placed ones, then the scatter round the slab, the
 * trail toward the tree and the carpet under it, as (x, z, turn, size) and (tilt, tilt, shade).
 * `share` of the scattered ones are made (the low tier's half); the hand-placed all stay.
 */
export function makeFallenGeometry(share = 1): InstancedBufferGeometry {
  const F = PETAL_FALL;
  const rand = rng(TREE.seed + 4);
  const shade = slabShade();
  // The way the slab's shade falls: from the footprint's corner to the same corner carried.
  const away = new Vector2().subVectors(shade[2]!, shade[1]!);
  const place: number[] = [];
  const lie: number[] = [];
  const free = (x: number, z: number): boolean => {
    if (Math.abs(x) < SLAB.width / 2 + F.clear && Math.abs(z) < SLAB.depth / 2 + F.clear)
      return false;
    for (const r of ROCKS)
      if (Math.hypot(x - r.at[0], z - r.at[1]) < r.radius * r.aspect + F.clear) return false;
    for (let k = 0; k < F.shadeReach; k++)
      if (inside(shade, x - away.x * k, z - away.y * k)) return false;
    return true;
  };
  const add = (x: number, z: number, yaw: number): void => {
    if (!free(x, z)) return;
    const far = Math.min(1, Math.hypot(x, z) / F.farAt);
    const size =
      lerp(F.size, F.farSize, far) * lerp(PETALS.sizeJitter[0], PETALS.sizeJitter[1], rand());
    place.push(x, z, yaw, size);
    lie.push(
      (rand() * 2 - 1) * F.tilt,
      (rand() * 2 - 1) * F.tilt,
      lerp(F.shade[0], F.shade[1], rand()),
    );
  };
  const turn = () => rand() * Math.PI * 2;
  for (const [x, z, deg] of F.near) add(x, z, (deg * Math.PI) / 180);
  for (let i = 0; i < Math.round(F.drift * share); i++) {
    // Even in distance, so the gravel's share that holds a petal thins as 1 / distance.
    const r = lerp(F.driftFrom, F.driftTo, rand());
    const a = turn();
    add(r * Math.cos(a), r * Math.sin(a), turn());
  }
  const wind = new Vector2(PETALS.windDir[0], PETALS.windDir[2]).normalize();
  for (let i = 0; i < Math.round(F.trail * share); i++) {
    // Down the wind from the tree, more of them near it, spread to either side.
    const d = rand() ** 1.6 * Math.hypot(TREE.at[0], TREE.at[1]) * 1.1;
    const w = (rand() + rand() - 1) * F.trailWidth * (1 + d * 0.15);
    add(TREE.at[0] + wind.x * d - wind.y * w, TREE.at[1] + wind.y * d + wind.x * w, turn());
  }
  for (let i = 0; i < Math.round(F.carpet * share); i++) {
    const r = F.carpetRadius * rand() ** 0.75;
    const a = turn();
    add(TREE.at[0] + r * Math.cos(a), TREE.at[1] + r * Math.sin(a), turn());
  }
  const geo = new InstancedBufferGeometry();
  petalQuad(geo);
  geo.setAttribute('aPlace', new InstancedBufferAttribute(new Float32Array(place), 4));
  geo.setAttribute('aLie', new InstancedBufferAttribute(new Float32Array(lie), 3));
  geo.instanceCount = place.length / 4;
  return geo;
}

const FALLEN_VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform float uGroundY;
attribute vec4 aPlace;
attribute vec3 aLie;
varying vec2 vUv;
varying float vAlpha;
varying float vShade;
${MARK_PLACE}
void main() {
  // The petal's own plane laid on the ground, cup upward, tipped a little, then turned. None lies
  // on the name in the sand: it is gone as far as the word has come.
  float clear = markHolds(markPlace(aPlace.xy)) ? 1.0 - uMarkShown : 1.0;
  vec3 v = position * aPlace.w * clear;
  vec3 f = vec3(v.x, v.z + v.x * aLie.x + v.y * aLie.y, v.y);
  float c = cos(aPlace.z);
  float s = sin(aPlace.z);
  vec3 p = vec3(aPlace.x + f.x * c - f.z * s, uGroundY + f.y, aPlace.y + f.x * s + f.z * c);
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vUv = uv;
  vAlpha = 1.0;
  vShade = aLie.z;
  #include <fog_vertex>
}
`;

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform float uTime;
uniform float uMode;
uniform float uStart;
uniform float uStill;
uniform float uCalm;
uniform vec4 uCurl;
uniform vec4 uFade;
uniform vec4 uGround;
uniform vec3 uSun;
uniform vec3 uCamPos;
uniform vec3 uCamF;
uniform vec3 uCamR;
uniform float uSkyline[${PETAL_BURST.columns}];
uniform vec2 uBeyond;
uniform vec2 uViewUp;
uniform float uLengthPx;
uniform vec2 uEdges;
attribute vec3 aSpawn;
attribute vec4 aCycle;
attribute vec4 aDrift;
attribute vec4 aSpin;
attribute float aSeed;
varying vec2 vUv;
varying float vAlpha;
varying float vShade;

float petalHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float petalNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(petalHash(i), petalHash(i + vec3(1, 0, 0)), f.x),
        mix(petalHash(i + vec3(0, 1, 0)), petalHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(petalHash(i + vec3(0, 0, 1)), petalHash(i + vec3(1, 0, 1)), f.x),
        mix(petalHash(i + vec3(0, 1, 1)), petalHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z) * 2.0 - 1.0;
}
vec3 petalPotential(vec3 q) {
  return vec3(
    petalNoise(q),
    petalNoise(q + vec3(31.4, -17.2, 9.1)),
    petalNoise(q + vec3(-8.3, 23.9, 41.7)));
}
/** The curl of a noise vector potential, by central differences: a divergence-free field. */
vec3 curlNoise(vec3 q) {
  const float e = 0.1;
  vec3 x0 = petalPotential(q - vec3(e, 0, 0));
  vec3 x1 = petalPotential(q + vec3(e, 0, 0));
  vec3 y0 = petalPotential(q - vec3(0, e, 0));
  vec3 y1 = petalPotential(q + vec3(0, e, 0));
  vec3 z0 = petalPotential(q - vec3(0, 0, e));
  vec3 z1 = petalPotential(q + vec3(0, 0, e));
  return vec3(
    (y1.z - y0.z) - (z1.y - z0.y),
    (z1.x - z0.x) - (x1.z - x0.z),
    (x1.y - x0.y) - (y1.x - y0.x)) / (2.0 * e);
}
vec3 turn(vec3 v, vec3 axis, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}

void main() {
  float span = aCycle.x;
  float fall = aCycle.z;
  bool lands = aCycle.w > 0.5;
  float age = uMode < 0.5 ? mod(uTime + aCycle.y, span) : uTime - uStart - aCycle.y;
  float tLand = lands ? (aSpawn.y - uGround.x) / fall : 1e9;
  float alpha = smoothstep(0.0, uFade.x, age);
  float curlK = 1.0;
  float lie = 0.0;
  if (lands) {
    alpha *= 1.0 - smoothstep(tLand, tLand + uFade.z, age);
    curlK = 1.0 - smoothstep(tLand - uFade.w, tLand, age);
    lie = smoothstep(tLand - uFade.w, tLand, age);
  } else {
    alpha *= (1.0 - smoothstep(span - uFade.y, span, age)) * step(0.0, age);
  }
  // The wind dying down: every drifting petal fades with it, in the air or just come down, so
  // none is left hanging when the clock stops and none appears from nothing as it lands.
  alpha *= 1.0 - uCalm;
  if (uStill > 0.5) {
    // Reduced motion: the landed petals lie still where they came down; the rest are not drawn.
    alpha = lands ? 1.0 : 0.0;
    age = tLand;
    curlK = 0.0;
    lie = 1.0;
  }
  if (alpha <= 0.001) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }
  float t = min(age, tLand);
  vec3 base = aSpawn + aDrift.xyz * t - vec3(0.0, fall * t, 0.0);
  if (uMode > 0.5) base.x = aSpawn.x - uEdges.x + aDrift.x * uEdges.y * t;
  vec3 q = base * uCurl.y + vec3(aSeed * 17.0, uTime * uCurl.z, aSeed * 5.0);
  vec3 c = base + curlNoise(q) * vec3(uCurl.x, uMode < 0.5 ? uCurl.w : 1.0, uCurl.x) * curlK;
  if (uMode < 0.5) c.y = max(c.y, lands ? uGround.x : uGround.y);
  // Keep-out: push the field smoothly away from the slab (monotonic, so paths never cross).
  if (uGround.z > 0.0) {
    float d = length(c.xz);
    float r = uGround.z;
    float pushed = d + r * exp(-(d * d) / (r * r));
    c.xz = d > 1e-4 ? c.xz * (pushed / d) : vec2(r, 0.0);
  }
  // The burst's paths are in the view at its start: screen x, and a height over the model's
  // skyline there. The line of sight to a petal passes over the paper by the petal's own reach on
  // screen and its clearance, so the petal is never seen against the model, and never touches it.
  if (uMode > 0.5) {
    float dist = length(uCamF);
    float least = dist * mix(uBeyond.x, uBeyond.y, fract(aSeed * 7.31));
    float ahead = max(uLengthPx * aDrift.w / aSpawn.z, least) * (1.0 + c.z - base.z);
    float at = clamp((c.x / ${PETAL_BURST.span.toFixed(3)} + 1.0) * 0.5, 0.0, 1.0) * ${(PETAL_BURST.columns - 1).toFixed(1)};
    int k = int(min(at, ${(PETAL_BURST.columns - 2).toFixed(1)}));
    float skyline = mix(uSkyline[k], uSkyline[k + 1], at - float(k));
    float reach = uViewUp.y * aDrift.w / ahead;
    float clear = aSpawn.y * exp(uCurl.w * (c.y - base.y)) * uViewUp.x;
    vec3 h = uCamPos + (ahead / dist) * (uCamF + c.x * uCamR);
    c = vec3(h.x, max(uGround.y, uCamPos.y + (skyline + reach + clear) * ahead), h.z);
  }
  vec3 v = position * aDrift.w;
  float angle = aSpin.w * age + aSeed * 6.2831853;
  vec3 vt = turn(v, aSpin.xyz, angle);
  vec3 nt = turn(vec3(0.0, 0.0, 1.0), aSpin.xyz, angle);
  float yaw = aSeed * 6.2831853;
  float cy = cos(yaw);
  float sy = sin(yaw);
  vec3 vf = vec3(v.x * cy - v.y * sy, v.z, v.x * sy + v.y * cy);
  vec3 p = c + mix(vt, vf, lie);
  vec3 n = normalize(mix(nt, vec3(0.0, 1.0, 0.0), lie));
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vUv = uv;
  vAlpha = alpha;
  vShade = 0.72 + 0.28 * abs(dot(n, uSun));
  #include <fog_vertex>
}
`;

/** The garden's petals (`burst` false) or the flourish's (`burst` true), reading `clock`. */
export function makePetalMaterial(clock: PetalClock, burst: boolean): ShaderMaterial {
  const sun = new Vector3(...SUN_OFFSET).normalize();
  const amp = burst ? PETAL_BURST.curlAmplitude : PETALS.curlAmplitude;
  const freq = burst ? PETAL_BURST.curlFrequency : PETALS.curlFrequency;
  const fade = burst
    ? new Vector4(PETAL_BURST.fadeInS, PETAL_BURST.fadeOutS, 0, 0)
    : new Vector4(PETALS.fadeInS, PETALS.fadeOutS, PETALS.lieS, PETALS.settleS);
  const ground = burst
    ? new Vector4(0, PETAL_BURST.floor, 0, 0)
    : new Vector4(
        GROUND_Y + PETALS.groundLift,
        GROUND_Y + PETALS.airFloor,
        Math.min(PETALS.keepOutRadius, GRAVEL.radius),
        0,
      );
  return new ShaderMaterial({
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.fog),
      // Shared, not copied: the scene advances this one object for every petal material.
      uTime: clock,
      uMode: { value: burst ? 1 : 0 },
      uStart: { value: NO_BURST },
      uStill: { value: 0 },
      uCalm: { value: 0 },
      uCurl: {
        value: burst
          ? new Vector4(amp, freq, 0, PETAL_BURST.curlLift)
          : new Vector4(amp, freq, PETALS.curlFlow, amp),
      },
      uFade: { value: fade },
      uGround: { value: ground },
      uSun: { value: sun },
      uCamPos: { value: new Vector3() },
      uCamF: { value: new Vector3() },
      uCamR: { value: new Vector3() },
      uSkyline: { value: Array.from({ length: PETAL_BURST.columns }, () => 0) },
      uBeyond: { value: new Vector2(...PETAL_BURST.beyond) },
      // A petal of size 1 seen from a meter off, CSS pixels (set as the burst begins).
      uLengthPx: { value: 1 },
      // How far past x −1 the view's left edge lies, and half the view's width, in the paths'
      // units (set as the burst begins).
      uEdges: { value: new Vector2(0, 1) },
      // Half the view's height as a slope (set as the burst begins), and how far a petal of size 1
      // reaches over a skyline running at `slope`, meters.
      uViewUp: { value: new Vector2(0, PETAL_REACH * Math.hypot(1, PETAL_BURST.slope)) },
      uColor: { value: new Color(PETALS.color) },
      uBase: { value: new Color(PETALS.base) },
    },
    vertexShader: VERTEX,
    fragmentShader: PETAL_FRAGMENT,
  });
}

/** The fallen petals' material: the drifting petal's outline and pinks, lying still. */
export function makeFallenMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.fog),
      ...markPlaceUniforms,
      uGroundY: { value: GROUND_Y + PETALS.groundLift + PETAL_FALL.tilt * PETALS.length },
      uColor: { value: new Color(PETALS.color) },
      uBase: { value: new Color(PETALS.base) },
    },
    vertexShader: FALLEN_VERTEX,
    fragmentShader: PETAL_FRAGMENT,
  });
}
