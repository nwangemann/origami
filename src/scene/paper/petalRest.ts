// The petal that stays with a finished model: its shape and material, the place it lies in, read from
// the drawn paper's own triangles, and its way there and off.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Matrix4,
  Quaternion,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { smootherstep } from '../../engine/motion/ease.ts';
import { PETAL_FRAGMENT } from '../garden/petalFragment.ts';
import { PETAL_REST } from '../../design/pages.ts';
import type { PetalPlace } from '../../models/site.ts';
import { PETALS } from '../garden/numbers.ts';
import { SUN_OFFSET } from '../view.ts';

/** Half the petal's width at `v` from its base (0) to its tip (1), as the petals' shader cuts it. */
const halfWidth = (v: number): number =>
  Math.sqrt(Math.max(0, Math.sin(Math.PI * (0.1 + 0.9 * v)))) * (0.55 + 0.45 * v);

/**
 * The petal as a real shape, so that it throws a petal's shadow: hollow side up, its rim and its
 * tip off the paper. It lies in x and y, tip toward +y, hollow toward +z.
 */
export function makeRestingGeometry(): BufferGeometry {
  const { rows, columns, hollow, tipLift, size } = PETAL_REST;
  const w = (PETALS.width * size) / 2;
  const l = PETALS.length * size;
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    for (let i = 0; i <= columns; i++) {
      const x = ((2 * i) / columns - 1) * halfWidth(v);
      pos.push(x * w, (v - 0.5) * l, hollow * x * x + tipLift * v * v);
      uv.push(x / 2 + 0.5, v);
      if (i === columns || j === rows) continue;
      const a = j * (columns + 1) + i;
      const b = a + columns + 1;
      index.push(a, a + 1, b + 1, a, b + 1, b);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

const RESTING_VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform vec3 uSun;
uniform float uAlpha;
varying vec2 vUv;
varying float vAlpha;
varying float vShade;
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vUv = uv;
  vAlpha = uAlpha;
  vec3 n = normalize(mat3(modelMatrix) * normal);
  vShade = mix(${PETAL_REST.shade[0].toFixed(2)}, ${PETAL_REST.shade[1].toFixed(2)}, abs(dot(n, uSun)));
  #include <fog_vertex>
}
`;

/** The material of the petal that stays with a finished model: the same outline and pinks. */
export function makeRestingMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.fog),
      uSun: { value: new Vector3(...SUN_OFFSET).normalize() },
      uAlpha: { value: 1 },
      uColor: { value: new Color(PETALS.color) },
      uBase: { value: new Color(PETALS.base) },
    },
    vertexShader: RESTING_VERTEX,
    fragmentShader: PETAL_FRAGMENT,
  });
}

/** The parts of a paper mesh that say where its paper is. */
export interface PaperSurface {
  positions: Float32Array;
  index: Uint32Array;
}

/** The triangles (nine numbers each) of the paper within `reach` of (x, z), seen from above. */
function near(paper: PaperSurface, x: number, z: number, reach: number): number[] {
  const { positions: p, index } = paper;
  const out: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]! * 3;
    const b = index[t + 1]! * 3;
    const c = index[t + 2]! * 3;
    if (
      Math.min(p[a]!, p[b]!, p[c]!) > x + reach ||
      Math.max(p[a]!, p[b]!, p[c]!) < x - reach ||
      Math.min(p[a + 2]!, p[b + 2]!, p[c + 2]!) > z + reach ||
      Math.max(p[a + 2]!, p[b + 2]!, p[c + 2]!) < z - reach
    )
      continue;
    for (const k of [a, b, c]) out.push(p[k]!, p[k + 1]!, p[k + 2]!);
  }
  return out;
}

/** The height of the highest paper over (x, z), or of the stone (0) where there is none. */
function heightAt(tris: number[], x: number, z: number): number {
  let top = 0;
  for (let t = 0; t < tris.length; t += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = tris.slice(t, t + 9) as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    const d = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (d === 0) continue;
    const u = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / d;
    const v = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / d;
    if (u < 0 || v < 0 || u + v > 1) continue;
    top = Math.max(top, ay + u * (by - ay) + v * (cy - ay));
  }
  return top;
}

/** The petal's place at rest and the way it comes. */
export interface PetalWay {
  place: Vector3;
  turn: Quaternion;
  /** Its size against the shape's own. */
  scale: number;
  /** From the place to where the fall begins: across the stone, and up. */
  from: Vector3;
  /** The way the wind carries it: to the visitor's right. */
  wind: Vector3;
  /** Along the stone, out from the middle of the paper: the way it goes when the paper moves. */
  out: Vector3;
}

const DEG = Math.PI / 180;

/**
 * Lays the petal down at (x, z), turned by `yawDeg`: tipped as the paper under it, and just high
 * enough that no point of it is under the paper's surface.
 */
export function layPetal(
  geo: BufferGeometry,
  paper: PaperSurface,
  [x, z, yawDeg, scale = 1]: PetalPlace,
): Omit<PetalWay, 'from' | 'wind'> {
  const reach = PETALS.length * PETAL_REST.size * scale;
  const tris = near(paper, x, z, reach);
  const e = reach / 4;
  const up = new Vector3(
    (heightAt(tris, x - e, z) - heightAt(tris, x + e, z)) / (2 * e),
    1,
    (heightAt(tris, x, z - e) - heightAt(tris, x, z + e)) / (2 * e),
  ).normalize();
  const tip = new Vector3(Math.sin(yawDeg * DEG), 0, Math.cos(yawDeg * DEG));
  tip.addScaledVector(up, -tip.dot(up)).normalize();
  const side = new Vector3().crossVectors(tip, up);
  const turn = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(side, tip, up));
  const at = geo.getAttribute('position');
  const v = new Vector3();
  let y = 0;
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i).multiplyScalar(scale).applyQuaternion(turn);
    y = Math.max(y, heightAt(tris, x + v.x, z + v.z) - v.y);
  }
  const out = new Vector3();
  for (let i = 0; i < paper.positions.length; i += 3) {
    out.x += x - paper.positions[i]!;
    out.z += z - paper.positions[i + 2]!;
  }
  out.normalize();
  return { place: new Vector3(x, y + PETAL_REST.gap, z), turn, scale, out };
}

const axis = new Vector3(...PETAL_REST.tumbleAxis).normalize();
const spin = new Quaternion();

/**
 * Writes the petal's place and turn `u` of the way down (0 to 1). It sinks more and more slowly,
 * swinging less and less, comes the last of the way straight down, and arrives with no speed, so it
 * is never seen to stop.
 */
export function petalAt(way: PetalWay, u: number, at: Vector3, turn: Quaternion): void {
  const left = 1 - u;
  const high = left ** PETAL_REST.sink;
  const aside = high ** PETAL_REST.steep;
  const swing =
    PETAL_REST.swing * Math.sin(2 * Math.PI * PETAL_REST.swings * left) * smootherstep(left);
  at.copy(way.place).addScaledVector(way.wind, swing);
  at.x += way.from.x * aside;
  at.y += way.from.y * high;
  at.z += way.from.z * aside;
  turn
    .copy(way.turn)
    .multiply(spin.setFromAxisAngle(axis, PETAL_REST.tumbleDeg * DEG * left * left));
}

/** The way back's box in the picture's top corner (`cameraCorner`), px. */
interface Corner {
  width: number;
  height: number;
  clear: number;
  right: boolean;
}

const spot = new Vector3();
const turned = new Quaternion();

/** Whether the petal, however it is turned, keeps clear of the corner's box all the way. */
function clearsCorner(
  way: PetalWay,
  camera: PerspectiveCamera,
  size: { width: number; height: number },
  corner: Corner,
): boolean {
  const half = (PETALS.length * PETAL_REST.size * way.scale) / 2;
  const top = Math.tan((camera.fov * DEG) / 2);
  for (let i = 0; i <= PETAL_REST.driftLooks; i++) {
    petalAt(way, i / PETAL_REST.driftLooks, spot, turned);
    spot.applyMatrix4(camera.matrixWorldInverse);
    // Pixels a meter where the petal is.
    const px = size.height / 2 / (-spot.z * top);
    const reach = half * px + corner.clear;
    const x = size.width / 2 + spot.x * px;
    const y = size.height / 2 - spot.y * px;
    const across = corner.right ? size.width - x : x;
    if (across + reach > 0 && across - reach < corner.width && y - reach < corner.height) {
      // Over the picture's edge, up or to the side, it is not seen.
      if (y + reach > corner.clear && across + reach > corner.clear) return false;
    }
  }
  return true;
}

/**
 * The way to that place in the view of `camera`: it begins over the picture's top edge and as far
 * from the eye as the place, whatever the view's height, so the petal is never large in the eye. It
 * comes from the left, as the flourish's other petals do, and from further left where it would
 * otherwise pass the way back in the `corner`: it then comes in by the picture's side, under it.
 */
export function wayTo(
  rest: Omit<PetalWay, 'from' | 'wind'>,
  camera: PerspectiveCamera,
  size: { width: number; height: number },
  corner: Corner,
): PetalWay {
  const { place } = rest;
  const right = new Vector3();
  const up = new Vector3();
  const back = new Vector3();
  camera.matrixWorld.extractBasis(right, up, back);
  const seen = place.clone().applyMatrix4(camera.matrixWorldInverse);
  const top = -seen.z * Math.tan((camera.fov * DEG) / 2);
  const rise = Math.max(0, top - seen.y) + PETALS.length * PETAL_REST.size;
  const way = { ...rest, from: new Vector3(), wind: right };
  const comeFrom = (drift: number): void => {
    way.from
      .copy(up)
      .multiplyScalar(rise)
      .addScaledVector(right, -rise * drift);
    way.from.y = Math.max(way.from.y, PETAL_REST.leastFall);
  };
  const { drift, driftMost, driftStep } = PETAL_REST;
  comeFrom(drift);
  if (corner.height === 0) return way;
  for (let d = drift; d <= driftMost; d += driftStep) {
    comeFrom(d);
    if (clearsCorner(way, camera, size, corner)) return way;
  }
  comeFrom(drift);
  return way;
}

/** Moves a petal that has let go on from where it was: up, and out over the stone. */
export function petalOff(way: PetalWay, gone: number, at: Vector3): void {
  const e = gone ** PETAL_REST.goEase;
  at.y += PETAL_REST.goUp * e;
  at.addScaledVector(way.out, PETAL_REST.goAside * e);
}
