// The weeping cherry, built once on the CPU from a seed: a bent trunk, three
// levels of tapered limbs and a last level of long twigs that arch out and hang, merged into one
// geometry, and the places of the blossom's clumps: strung down the hanging twigs, and in clusters over
// the crown. Coordinates are the tree's own: its foot at the origin, y up.
import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  MeshStandardMaterial,
  OneFactor,
  ShaderMaterial,
  Sphere,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector3,
  Vector4,
  ZeroFactor,
} from 'three';
import { BLOSSOM, FLOWER, PETALS, TREE } from './numbers.ts';
import { clamp01, lerp, noise3, rng } from './noise.ts';

const DEG = Math.PI / 180;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** One branch: a quadratic Bézier from `a` through control `c` to `b`, radius `r0` → `r1`. */
interface Branch {
  level: number;
  a: Vector3;
  c: Vector3;
  b: Vector3;
  r0: number;
  r1: number;
  length: number;
}

function pointAt(br: Branch, t: number, out: Vector3): Vector3 {
  const u = 1 - t;
  return out
    .copy(br.a)
    .multiplyScalar(u * u)
    .addScaledVector(br.c, 2 * u * t)
    .addScaledVector(br.b, t * t);
}

function tangentAt(br: Branch, t: number, out: Vector3): Vector3 {
  const u = 1 - t;
  return out
    .subVectors(br.c, br.a)
    .multiplyScalar(2 * u)
    .addScaledVector(new Vector3().subVectors(br.b, br.c), 2 * t)
    .normalize();
}

/** The radius along a branch; the trunk flares where it meets the ground. */
function radiusAt(br: Branch, t: number): number {
  const r = lerp(br.r0, br.r1, t);
  if (br.level > 0 || t >= TREE.flareLength) return r;
  const f = 1 - t / TREE.flareLength;
  return r * (1 + TREE.flare * f * f);
}

/** A unit vector at right angles to `v`. */
function perpendicular(v: Vector3, out: Vector3): Vector3 {
  const ref = Math.abs(v.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  return out.crossVectors(v, ref).normalize();
}

/** The branch skeleton: the trunk, then `TREE.children` branches on every branch, level by level. */
function growBranches(): Branch[] {
  const rand = rng(TREE.seed);
  const range = (r: readonly [number, number] | readonly number[]) => lerp(r[0], r[1], rand());
  const lean = TREE.trunkLeanDeg * DEG;
  const leanAz = TREE.trunkLeanToDeg * DEG;
  const up = new Vector3(
    Math.sin(lean) * Math.cos(leanAz),
    Math.cos(lean),
    Math.sin(lean) * Math.sin(leanAz),
  );
  // The trunk bows to one side at its middle and comes back over its foot.
  const bow = perpendicular(up, new Vector3()).applyAxisAngle(up, rand() * Math.PI * 2);
  const trunk: Branch = {
    level: 0,
    a: new Vector3(),
    c: up
      .clone()
      .multiplyScalar(TREE.trunkLength / 2)
      .addScaledVector(bow, TREE.trunkBend * TREE.trunkLength),
    b: up.clone().multiplyScalar(TREE.trunkLength),
    r0: TREE.trunkRadius,
    r1: TREE.trunkRadius * TREE.taper,
    length: TREE.trunkLength,
  };
  const all: Branch[] = [trunk];
  let parents = [trunk];
  const t = new Vector3();
  const w = new Vector3();
  const side = new Vector3();
  for (let level = 1; level <= TREE.children.length; level++) {
    const next: Branch[] = [];
    const k = level - 1;
    for (const parent of parents) {
      const n = TREE.children[k]!;
      const phase = rand() * Math.PI * 2;
      for (let i = 0; i < n; i++) {
        const at = lerp(TREE.attachFrom[k]!, 1, (i + rand() * 0.5) / n);
        const start = pointAt(parent, Math.min(at, 1), new Vector3());
        tangentAt(parent, Math.min(at, 1), t);
        perpendicular(t, w);
        w.applyAxisAngle(t, phase + i * GOLDEN * (level === 1 ? 1.6 : 1) + rand() * 0.6);
        const spread = range(TREE.spreadDeg[k]!) * DEG;
        const dir = t.clone().multiplyScalar(Math.cos(spread)).addScaledVector(w, Math.sin(spread));
        dir.y += TREE.rise[k]!;
        dir.normalize();
        let length = parent.length * range(TREE.lengthScale[k]!);
        perpendicular(dir, side).applyAxisAngle(dir, rand() * Math.PI * 2);
        let b: Vector3;
        let c: Vector3;
        if (level === TREE.children.length) {
          // A hanging twig: out from the limb, over a shoulder, then straight down to its tip.
          const tipY = Math.min(range(TREE.weepTip), start.y - TREE.weepMinFall);
          const fall = start.y - tipY;
          const out = range(TREE.weepOut);
          const flat = Math.hypot(dir.x, dir.z) || 1;
          c = start
            .clone()
            .add(new Vector3((dir.x / flat) * out, TREE.weepRise * fall, (dir.z / flat) * out));
          b = new Vector3(c.x, tipY, c.z).addScaledVector(side, TREE.bend * fall);
          length = fall + out;
        } else {
          b = start
            .clone()
            .addScaledVector(dir, length)
            .add(new Vector3(0, -TREE.droop[k]! * length, 0));
          c = start
            .clone()
            .addScaledVector(dir, length / 2)
            .addScaledVector(side, TREE.bend * length);
        }
        const r0 =
          level === TREE.children.length
            ? TREE.weepRadius
            : Math.max(TREE.minRadius, radiusAt(parent, Math.min(at, 1)) * TREE.radiusScale);
        next.push({
          level,
          a: start,
          c,
          b,
          r0,
          r1: Math.max(TREE.minRadius, Math.min(r0, r0 * TREE.taper)),
          length,
        });
      }
    }
    all.push(...next);
    parents = next;
  }
  return all;
}

/** Bark: every branch as a tube of rings, with vertex colors, merged into one geometry. */
function barkGeometry(branches: Branch[]): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const bark: number[] = [];
  const indices: number[] = [];
  const base = new Color(TREE.color);
  const col = new Color();
  const p = new Vector3();
  const t = new Vector3();
  const n = new Vector3();
  const bn = new Vector3();
  const d = new Vector3();
  for (const br of branches) {
    const radial = TREE.radial[br.level]!;
    const rings = TREE.rings[br.level]!;
    const first = positions.length / 3;
    const furrowed = Math.max(0, 1 - br.level / TREE.furrowLevels);
    tangentAt(br, 0, t);
    perpendicular(t, n);
    for (let j = 0; j <= rings; j++) {
      const s = j / rings;
      pointAt(br, s, p);
      tangentAt(br, s, t);
      // Carry the frame along the branch: keep n at right angles to the new tangent.
      n.addScaledVector(t, -n.dot(t)).normalize();
      bn.crossVectors(t, n);
      const r = radiusAt(br, s);
      for (let i = 0; i < radial; i++) {
        const a = (i / radial) * Math.PI * 2;
        d.copy(n).multiplyScalar(Math.cos(a)).addScaledVector(bn, Math.sin(a));
        positions.push(p.x + d.x * r, p.y + d.y * r, p.z + d.z * r);
        normals.push(d.x, d.y, d.z);
        // Where on the bark this is: round the branch as a unit circle, so no seam shows.
        bark.push(Math.cos(a), Math.sin(a), s * br.length, furrowed);
        const jitter = noise3(p.x * 9 + d.x, p.y * 9 + d.y, p.z * 9 + d.z, TREE.seed);
        col.copy(base).multiplyScalar(1 + TREE.colorJitter * jitter);
        colors.push(col.r, col.g, col.b);
      }
    }
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < radial; i++) {
        const i1 = (i + 1) % radial;
        const a = first + j * radial + i;
        const b = first + j * radial + i1;
        const c = first + (j + 1) * radial + i1;
        const e = first + (j + 1) * radial + i;
        indices.push(a, b, e, b, c, e);
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geo.setAttribute('aBark', new BufferAttribute(new Float32Array(bark), 4));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/** The blossom's clumps: center and radius, then tone (0 pale, 1 deep), shade and a seed. */
interface Blossom {
  disc: Float32Array;
  look: Float32Array;
  /** The centers alone, in the tree's own coordinates (x, y, z per clump). */
  centers: Float32Array;
  bounds: Sphere;
  count: number;
}

function placeBlossom(branches: Branch[], count: number): Blossom {
  const rand = rng(TREE.seed + 1);
  const last = TREE.children.length;
  const twigs = branches.filter((b) => b.level === last);
  const limbs = branches.filter((b) => b.level === last - 1);
  const crown = Math.round(count * BLOSSOM.crownShare);
  const onTwig = (count - crown) / twigs.length;
  const disc = new Float32Array(count * 4);
  const look = new Float32Array(count * 3);
  const centers = new Float32Array(count * 3);
  const points: Vector3[] = [];
  const o = new Vector3();
  for (let i = 0; i < count; i++) {
    // The first clumps cloud the crown over the limbs; the rest are strung down the hanging twigs,
    // each in a stretch of its own so that no part of a twig is left bare, paling toward the tip.
    const onCrown = i < crown;
    const set = onCrown ? BLOSSOM.crown : BLOSSOM.strand;
    const k = onCrown ? i : i - crown;
    const br = onCrown ? limbs[k % limbs.length]! : twigs[k % twigs.length]!;
    const along = onCrown
      ? rand()
      : Math.sqrt(Math.min(1, (Math.floor(k / twigs.length) + rand()) / onTwig));
    const s = lerp(set.along[0], set.along[1], along);
    const p = pointAt(br, s, new Vector3());
    // A uniform point in the cluster's ellipsoid.
    do o.set(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1);
    while (o.lengthSq() > 1);
    const inner = 1 - o.length();
    o.y *= set.flatten;
    p.addScaledVector(o, set.radius);
    if (onCrown) p.y += BLOSSOM.crown.lift;
    const thin = onCrown ? 1 : lerp(1, BLOSSOM.strand.tipSize, s);
    points.push(p);
    disc.set([p.x, p.y, p.z, lerp(set.size[0], set.size[1], rand() ** 2) * thin], i * 4);
    centers.set([p.x, p.y, p.z], i * 3);
    const deep = rand() < BLOSSOM.toneDeepShare * (onCrown ? 1 : 1 - s) + (onCrown ? 0 : 0.08);
    // Shade: the crown is lit from above, a strand is a little darker inside its own cluster
    // and toward the limb it hangs from.
    const lit = onCrown ? clamp01(0.5 + 0.5 * o.y) : clamp01(0.35 + 0.65 * s - 0.3 * inner);
    const shade = lerp(BLOSSOM.shadeLow, 1, lit) + (rand() * 2 - 1) * BLOSSOM.shadeJitter;
    look.set([deep ? 1 : 0, shade, rand()], i * 3);
  }
  // The quad's own bounds say nothing about where the clumps are: bound the crown instead.
  const bounds = new Sphere().setFromPoints(points);
  bounds.radius += BLOSSOM.crown.size[1];
  return { disc, look, centers, bounds, count };
}

/** Everything the tree needs, from its seed: bark geometry and blossom clumps. */
export interface TreeBuild {
  bark: BufferGeometry;
  blossom: InstancedBufferGeometry;
  /** Clump centers in the tree's own coordinates (x, y, z per clump), where petals start. */
  blossomCenters: Float32Array;
}

/** A unit quad facing +z, the blossom clump's billboard (uv 0..1 across it). */
function discQuad(geo: BufferGeometry): void {
  geo.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3),
  );
  geo.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
}

const grown = new Map<number, { bark: BufferGeometry; blossom: Blossom }>();

/**
 * The tree with this many clumps, grown on first use and kept for the page (React may ask several
 * times before the scene mounts, and again on each visit); every call returns geometries of its
 * own over the same arrays, for the caller to dispose of.
 */
export function buildTree(blossomCount: number = BLOSSOM.count): TreeBuild {
  let made = grown.get(blossomCount);
  if (!made) {
    const branches = growBranches();
    made = { bark: barkGeometry(branches), blossom: placeBlossom(branches, blossomCount) };
    grown.set(blossomCount, made);
  }
  const bark = new BufferGeometry();
  for (const [name, a] of Object.entries(made.bark.attributes))
    bark.setAttribute(name, new BufferAttribute(a.array, a.itemSize));
  bark.setIndex(new BufferAttribute(made.bark.index!.array, 1));
  bark.boundingSphere = made.bark.boundingSphere!.clone();
  const bl = made.blossom;
  const blossom = new InstancedBufferGeometry();
  discQuad(blossom);
  blossom.setAttribute('aDisc', new InstancedBufferAttribute(bl.disc, 4));
  blossom.setAttribute('aLook', new InstancedBufferAttribute(bl.look, 3));
  blossom.instanceCount = bl.count;
  blossom.boundingSphere = bl.bounds.clone();
  return { bark, blossom, blossomCenters: bl.centers };
}

const BLOSSOM_VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform vec4 uSpread;
uniform vec2 uLobes;
attribute vec4 aDisc;
attribute vec3 aLook;
varying vec2 vPos;
flat varying vec2 vLook;
// Each flower: its middle, and the way it is turned, as long as its radius.
flat varying vec4 vFlower[${FLOWER.most}];
float flowerHash(float n) {
  return fract(sin(n * 12.9898) * 43758.5453);
}
void main() {
  // A billboard: the clump's center through the model-view, its corners added in view space.
  vec4 mvPosition = modelViewMatrix * vec4(aDisc.xyz, 1.0);
  mvPosition.xy += position.xy * aDisc.w;
  gl_Position = projectionMatrix * mvPosition;
  vPos = position.xy;
  vLook = aLook.xy;
  float seed = aLook.z * 97.0;
  float count = floor(mix(uLobes.x, uLobes.y + 0.999, flowerHash(seed)));
  for (int i = 0; i < ${FLOWER.most}; i++) {
    float k = float(i);
    float n = seed + 7.0 * k;
    float a = 6.2831853 * (aLook.z + (k + 0.5 * flowerHash(n + 1.0)) / (count - 1.0));
    float ring = mix(uSpread.x, uSpread.y, flowerHash(n + 2.0));
    float size = mix(uSpread.z, uSpread.w, flowerHash(n + 3.0));
    // The last one stands in front, near the middle; those past the count have no size.
    if (k > count - 1.5) ring *= 0.25;
    if (k > count - 0.5) size = 0.0;
    float t = 6.2831853 * flowerHash(n + 4.0);
    vFlower[i] = vec4(ring * cos(a), ring * sin(a), size * cos(t), size * sin(t));
  }
  #include <fog_vertex>
}
`;

const BLOSSOM_FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform vec3 uPale;
uniform vec3 uDeep;
uniform vec3 uHeart;
uniform vec4 uFlower;
uniform float uDepth;
uniform vec2 uParted;
uniform float uCut;
varying vec2 vPos;
flat varying vec2 vLook;
flat varying vec4 vFlower[${FLOWER.most}];
void main() {
  // One pixel, in shares of the clump's radius.
  float px = max(length(vec2(dFdx(vPos.x), dFdy(vPos.x))), 1e-5);
  vec3 pink = mix(uPale, uDeep, vLook.x) * vLook.y;
  vec3 col = pink;
  float a = 0.0;
  for (int i = 0; i < ${FLOWER.most}; i++) {
    vec4 f = vFlower[i];
    float size = length(f.zw);
    if (size < 0.01) continue;
    vec2 axis = f.zw / size;
    vec2 d = vPos - f.xy;
    d = vec2(dot(d, axis), dot(d, vec2(-axis.y, axis.x)));
    // Seen at a slant: narrower one way, each flower by its own amount.
    d.y /= mix(uFlower.y, 1.0, fract(f.x * 7.0 + 3.0));
    float r = length(d);
    if (r > size + px) continue;
    // Five petals: cos 5t from cos t, so no angle is needed.
    float c = d.x / max(r, 1e-4);
    float c2 = c * c;
    float petals = sqrt(max(0.0, 0.5 + 0.5 * c * (5.0 + c2 * (16.0 * c2 - 20.0))));
    // Petals too small to be told apart close into a round flower, so no gap of a pixel flickers.
    float parted = smoothstep(uParted.x, uParted.y, size / px);
    float edge = size * mix(mix(0.95, uFlower.x, parted), 1.0, petals);
    float cover = clamp((edge - r) / px + 0.5, 0.0, 1.0);
    // The heart evens out into the whole flower as it nears a pixel in size.
    float seen = clamp(uFlower.w * size / px - 0.5, 0.0, 1.0);
    float heart = mix(0.3 * uFlower.w, 1.0 - smoothstep(0.0, uFlower.w * size, r), seen);
    vec3 flower = mix(pink, uHeart * vLook.y, uFlower.z * heart);
    flower *= 1.0 - uDepth * (1.0 - float(i) / ${(FLOWER.most - 1).toFixed(1)});
    col = mix(col, flower, a > 0.0 ? cover : 1.0);
    a = max(a, cover);
  }
  if (a < uCut) discard;
  gl_FragColor = vec4(col, a);
  #include <fog_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * The blossom: clumps of flowers facing the camera, opaque in depth, their edges one pixel soft
 * through alpha-to-coverage, so no sorting is needed. A canvas without multisampling draws every
 * kept pixel whole, so there an edge is cut where it is half covered.
 */
export function makeBlossomMaterial(): ShaderMaterial {
  const mat = new ShaderMaterial({
    fog: true,
    alphaToCoverage: true,
    // Color replaces what is behind; the canvas keeps its own alpha, so a soft edge never lets
    // the page show through.
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: ZeroFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.fog),
      uPale: { value: new Color(BLOSSOM.pale) },
      uDeep: { value: new Color(BLOSSOM.deep) },
      uHeart: { value: new Color(PETALS.base) },
      uLobes: { value: new Vector2(FLOWER.least, FLOWER.most) },
      uSpread: { value: new Vector4(...FLOWER.ring, ...FLOWER.radius) },
      uFlower: { value: new Vector4(FLOWER.notch, FLOWER.slant, FLOWER.heart, FLOWER.heartTo) },
      uDepth: { value: FLOWER.depth },
      uParted: { value: new Vector2(...FLOWER.partedPx) },
      uCut: { value: 0.01 },
    },
    vertexShader: BLOSSOM_VERTEX,
    fragmentShader: BLOSSOM_FRAGMENT,
  });
  mat.onBeforeCompile = (_shader, renderer) => {
    if (!renderer.getContextAttributes()?.antialias) mat.uniforms.uCut!.value = 0.5;
  };
  return mat;
}

const BARK_PARS = /* glsl */ `#include <common>
uniform vec4 uFurrow;
varying vec4 vBark;
float barkHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float barkNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(barkHash(i), barkHash(i + vec3(1, 0, 0)), f.x),
        mix(barkHash(i + vec3(0, 1, 0)), barkHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(barkHash(i + vec3(0, 0, 1)), barkHash(i + vec3(1, 0, 1)), f.x),
        mix(barkHash(i + vec3(0, 1, 1)), barkHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z) * 2.0 - 1.0;
}`;

const BARK_COLOR = /* glsl */ `#include <color_fragment>
  // Furrows: the lines where a noise drawn out along the branch crosses zero.
  vec3 bAt = vec3(normalize(vBark.xy) * uFurrow.x, vBark.z * uFurrow.y) + 41.0;
  float bFade = vBark.w * (1.0 - smoothstep(0.35, 0.9, length(fwidth(bAt.xy))));
  float bRidge = smoothstep(0.0, 0.4, abs(barkNoise(bAt)));
  diffuseColor.rgb *= 1.0 + bFade * mix(-uFurrow.z, uFurrow.w, bRidge);`;

/** Bark: the branches' vertex colors, fully rough, with long furrows, fogged like the rest. */
export function makeBarkMaterial(): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({
    vertexColors: true,
    roughness: TREE.roughness,
    metalness: 0,
  });
  const uFurrow = {
    value: new Vector4(TREE.furrows, 1 / TREE.furrowLength, TREE.furrowShade, TREE.furrowLift),
  };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFurrow = uFurrow;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aBark;\nvarying vec4 vBark;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBark = aBark;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', BARK_PARS)
      .replace('#include <color_fragment>', BARK_COLOR);
  };
  mat.customProgramCacheKey = () => 'origami-bark';
  return mat;
}
