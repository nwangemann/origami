// The slab's granite. Its pattern of crystals is drawn once by the GPU into a small repeating
// texture, with mipmaps, and laid over the slab in one piece: down the sides it carries on from the
// top, so that the grain runs over the edge.
import {
  Color,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  NoColorSpace,
  OrthographicCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  ShaderChunk,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { MESH } from '../../engine/mesh/constants.ts';
import { GRANITE, SKY, SLAB } from './numbers.ts';
import { centroidNormal, withWorldPos } from './materials.ts';
import {
  WASH_LIGHT,
  WASH_PARS,
  WASH_ROUGH,
  washColor,
  washUniforms,
  type WashWay,
} from './wash.ts';

const { crystals: CRYSTALS, largeCrystals: LARGE, mica: MICA } = GRANITE;
/** A number as the shader's language writes a float. */
const f = (n: number) => n.toFixed(4);
const between = ([from, to]: readonly [number, number], at: string) =>
  `mix(${f(from)}, ${f(to)}, ${at})`;
const flakes = (m: typeof MICA.large | typeof MICA.small, at: string, seed: number) =>
  `flakes(${at}, ${m.cells}, ${seed}, crowd, vec2(${m.size.map(f).join(', ')}), px * ${f(m.cells)})`;

const TILE = /* glsl */ `
precision highp float;
precision highp int;
varying vec2 vTile;
uvec3 pcg(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 rnd(ivec2 c, int n, int seed) {
  ivec2 w = ((c % n) + n) % n;
  return vec3(pcg(uvec3(uint(w.x), uint(w.y), uint(seed)))) / 4294967295.0;
}
/** Smooth noise in [-1, 1] that repeats, n cells across the tile. */
float noise(vec2 uv, int n, int seed) {
  vec2 p = uv * float(n);
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define G(o) dot(rnd(i + o, n, seed).xy * 2.0 - 1.0, f - vec2(o))
  return 1.5 * mix(mix(G(ivec2(0, 0)), G(ivec2(1, 0)), u.x), mix(G(ivec2(0, 1)), G(ivec2(1, 1)), u.x), u.y);
}
float fbm(vec2 uv, int n, int seed, int octaves) {
  float s = 0.0, a = 0.5;
  for (int k = 0; k < octaves; k++) { s += a * noise(uv, n, seed + k); a *= 0.5; n *= 2; }
  return s;
}
/** The nearest crystal: its three random numbers, and the way to its border in cells. */
vec4 crystal(vec2 uv, int n, int seed) {
  vec2 p = uv * float(n);
  ivec2 i = ivec2(floor(p));
  float a = 1e9, b = 1e9;
  vec3 id = vec3(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 c = i + ivec2(x, y);
    vec3 r = rnd(c, n, seed);
    vec3 q = rnd(c, n, seed + 91);
    // Crystals are longer one way than the other, each its own way.
    vec2 d = vec2(c) + 0.5 + 0.9 * (r.xy - 0.5) - p;
    float t = q.x * 6.2832;
    d = mat2(cos(t), -sin(t), sin(t), cos(t)) * d * vec2(0.72, 1.3);
    float e = max(abs(d.x) * 0.9 + abs(d.y) * 0.45, length(d) * 0.95) - 0.35 * (q.y - 0.5);
    if (e < a) { b = a; a = e; id = vec3(q.z, r.z, q.y); } else b = min(b, e);
  }
  return vec4(id, b - a);
}
/** Scattered flakes with straight sides: 1 inside one. share: how many cells hold one. */
float flakes(vec2 uv, int n, int seed, float share, vec2 size, float px) {
  vec2 p = uv * float(n);
  ivec2 i = ivec2(floor(p));
  float m = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 c = i + ivec2(x, y);
    vec3 q = rnd(c, n, seed + 17);
    if (q.z > share) continue;
    vec3 r = rnd(c, n, seed);
    vec2 d = vec2(c) + 0.5 + 0.8 * (r.xy - 0.5) - p;
    float t = q.x * 6.2832;
    d = abs(mat2(cos(t), -sin(t), sin(t), cos(t)) * d);
    float s = mix(size.x, size.y, q.y * q.y);
    // Six-sided, cut short along one side, thinner or thicker.
    float e = max(d.y * (1.1 + 1.6 * r.z), d.x * 0.866 + d.y * 0.5) - s;
    m = max(m, 1.0 - smoothstep(-px, px, e));
  }
  return m;
}
/** The stone at a point of the tile: tone about 1 in r, the second reading's in g. */
vec2 stone(vec2 uv, float px) {
  // Granite: milky and gray feldspar, glassy gray quartz, black mica.
  vec2 w = uv + vec2(noise(uv, 260, 3), noise(uv, 260, 4)) * 0.0009;
  vec4 c = crystal(w, ${CRYSTALS.cells}, 11);
  bool milky = c.x < ${f(CRYSTALS.milky.share)};
  bool glassy = !milky && c.x < ${f(CRYSTALS.milky.share + CRYSTALS.glassy.share)};
  float tone = milky ? ${between(CRYSTALS.milky.tones, 'c.y')} : glassy ? ${between(CRYSTALS.glassy.tones, 'c.y')} : ${between(CRYSTALS.gray.tones, 'c.y')};
  // Glassy crystals are darker in their depth; all of them part along a fine seam.
  tone *= 1.0 - (glassy ? ${f(CRYSTALS.depth.glassy)} : ${f(CRYSTALS.depth.other)}) * smoothstep(0.0, 0.35, c.w);
  tone *= ${f(1 - CRYSTALS.seam)} + ${f(CRYSTALS.seam)} * smoothstep(0.02, 0.10, c.w);
  // Larger crystals among the rest: pale feldspar and glassy quartz.
  vec4 l = crystal(w + 0.37, ${LARGE.cells}, 23);
  if (l.x < ${f(LARGE.milky.share + LARGE.glassy.share)} && l.w > 0.08) tone = (l.x < ${f(LARGE.milky.share)} ? ${between(LARGE.milky.tones, 'l.y')} : ${between(LARGE.glassy.tones, 'l.y')}) * (${f(1 - LARGE.seam)} + ${f(LARGE.seam)} * smoothstep(0.08, 0.16, l.w));
  tone *= 1.0 + ${GRANITE.mottle.map((m, k) => `${f(m.weight)} * noise(uv, ${m.cells}, ${5 + k})`).join(' + ')};
  // Mica lies in small, straight-sided flakes, closer together in some places than in others.
  float crowd = ${f(MICA.share)} + ${f(MICA.crowdShare)} * smoothstep(-0.25, 0.35, fbm(uv, ${MICA.crowdCells}, 77, 2));
  float mica = ${flakes(MICA.large, 'w', 31)};
  mica = max(mica, ${f(MICA.smallCover)} * ${flakes(MICA.small, 'w + 0.21', 35)});
  tone = mix(tone, ${f(MICA.tone)}, mica * ${f(MICA.cover)});
  return vec2(tone, 1.0 + 1.6 * fbm(uv, 9, 41, 3));
}
void main() {
  float px = 1.0 / TILE_SIZE;
  vec2 sum = vec2(0.0);
  for (int j = 0; j < SAMPLES; j++) for (int i = 0; i < SAMPLES; i++)
    sum += stone(vTile + (vec2(i, j) + 0.5 - 0.5 * float(SAMPLES)) * px / float(SAMPLES), px * 0.5);
  // Half scale, so that tones up to 2 fit.
  gl_FragColor = vec4(sum / float(2 * SAMPLES * SAMPLES), 0.0, 1.0);
}`;

/** A tile being drawn or drawn: its target, what draws it, and how far it has come. */
interface Tile {
  target: WebGLRenderTarget;
  scene: Scene;
  camera: OrthographicCamera;
  /** The shader has compiled; strips drawn so far; how far the pattern has faded in (0..1). */
  compiled: boolean;
  strips: number;
  shown: { value: number };
}

/** Sets a tile up and starts compiling its shader, off the main thread where the browser can. */
function startTile(gl: WebGLRenderer, size: number): Tile {
  const target = new WebGLRenderTarget(size, size, {
    colorSpace: NoColorSpace,
    depthBuffer: false,
    generateMipmaps: true,
    magFilter: LinearFilter,
    minFilter: LinearMipmapLinearFilter,
    wrapS: RepeatWrapping,
    wrapT: RepeatWrapping,
    anisotropy: GRANITE.anisotropy,
  });
  target.scissorTest = true;
  const material = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    defines: { TILE_SIZE: size.toFixed(1), SAMPLES: GRANITE.samples },
    vertexShader:
      'varying vec2 vTile; void main() { vTile = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: TILE,
  });
  const scene = new Scene();
  scene.add(new Mesh(new PlaneGeometry(2, 2), material));
  const tile: Tile = {
    target,
    scene,
    camera: new OrthographicCamera(),
    compiled: false,
    strips: 0,
    shown: { value: 0 },
  };
  const done = () => {
    tile.compiled = true;
  };
  // Compiled for the target it will be drawn into: a program for the canvas is another one. A
  // failed compile shows in the console when the first strip is drawn.
  const before = gl.getRenderTarget();
  gl.setRenderTarget(target);
  gl.compileAsync(scene, tile.camera).then(done, done);
  gl.setRenderTarget(before);
  return tile;
}

const tiles = new WeakMap<WebGLRenderer, Tile>();
/**
 * The renderer's tile, kept as long as it lives: React makes and drops the material more than once,
 * and a device placed in the low tier after its first frames keeps the large tile it has.
 */
function tileOf(gl: WebGLRenderer, size: number): Tile {
  const kept = tiles.get(gl);
  if (kept) return kept;
  const tile = startTile(gl, size);
  tiles.set(gl, tile);
  // A lost context loses what was drawn: draw it again.
  gl.domElement.addEventListener('webglcontextrestored', () => {
    tile.strips = 0;
    tile.shown.value = 0;
  });
  return tile;
}

/**
 * A frame's share of the slab's start: a strip of its tile once the shader has compiled, then the
 * pattern's fade. True while there is more to do, so that the caller keeps drawing.
 */
export function tendGranite(gl: WebGLRenderer, dt: number): boolean {
  const tile = tiles.get(gl);
  if (!tile) return false;
  if (tile.strips < GRANITE.strips) {
    if (!tile.compiled) return true;
    const { target } = tile;
    const rows = target.height / GRANITE.strips;
    target.scissor.set(0, tile.strips * rows, target.width, rows);
    const before = gl.getRenderTarget();
    gl.setRenderTarget(target);
    gl.render(tile.scene, tile.camera);
    gl.setRenderTarget(before);
    tile.strips++;
    return true;
  }
  if (tile.shown.value >= 1) return false;
  tile.shown.value = Math.min(1, tile.shown.value + dt / GRANITE.fadeSeconds);
  return true;
}

const SURFACE = /* glsl */ `#include <color_fragment>
  // The way out of the slab, level: down the sides the pattern carries on from the top.
  vec3 sOut = inverseTransformDirection(normalize(vNormal), viewMatrix);
  vec2 sPlace = vGardenPos.xz - sOut.xz / max(length(sOut.xz), 0.001) * min(vGardenPos.y, 0.0);
  float sFirst = texture2D(uTile, sPlace / uTiles.x).r * 2.0;
  float sSecond = texture2D(uTile, sPlace.yx / uTiles.y + 0.31).g * 2.0;
  // Plain until the tile is drawn.
  float sTone = mix(1.0, (1.0 + uWeights.x * (sFirst - 1.0)) * (1.0 + uWeights.y * (sSecond - 1.0)), uShown);
  // The worked edge is a little paler than the faces it parts.
  float sEdge = smoothstep(0.05, 0.75, sOut.y) * (1.0 - smoothstep(0.93, 0.995, sOut.y));
  diffuseColor.rgb *= sTone * (1.0 + uEdge * sEdge);
  // Pale crystals are a little warm, glassy ones a little cool.
  diffuseColor.rgb *= mix(vec3(${GRANITE.tints.glassy.map(f).join(', ')}), vec3(${GRANITE.tints.milky.map(f).join(', ')}), smoothstep(0.85, 1.2, sTone));`;

/**
 * The paper's shadow, looked up where the paper lies, `MESH.slabGapMeters` over the stone, and
 * without the depth offset that keeps paper from shading itself: the slab casts nothing. With the
 * gap and the offset a sunlit line parted a standing model from its own shadow.
 */
const SHADOW_AT = ShaderChunk.shadowmap_vertex.replace(
  'directionalLightShadows[ i ].shadowNormalBias',
  MESH.slabGapMeters.toFixed(5),
);
const SHADOW = ShaderChunk.lights_fragment_begin.replace(
  'directionalLightShadow.shadowBias',
  '0.0',
);

const LIGHT = /* glsl */ `#include <lights_fragment_end>
  reflectedLight.indirectDiffuse *= mix(vec3(1.0), uFill, 0.35 + 0.65 * smoothstep(0.0, 0.6, sOut.y)) * (1.0 + ${GRANITE.bounce.toFixed(2)} * (1.0 - smoothstep(0.3, 1.0, sOut.y)));
  // A trace of the sky, as a honed face gives at a low angle.
  float sAway = 1.0 - saturate(dot(geometryNormal, geometryViewDir));
  float sMirror = 0.04 + 0.96 * sAway * sAway * sAway * sAway * sAway;
  reflectedLight.indirectSpecular += uSky * uSheen * sMirror * (0.7 + 0.3 * sSecond);`;

/** The slab's material; `tendGranite` draws its tile over the first frames. */
export function makeGraniteMaterial(
  gl: WebGLRenderer,
  size: number,
  wash: WashWay | null = null,
): MeshStandardMaterial {
  const look = GRANITE;
  const tile = tileOf(gl, size);
  const mat = new MeshStandardMaterial({
    color: look.color,
    roughness: SLAB.roughness,
    metalness: SLAB.metalness,
  });
  const sky = new Color(SKY.horizon).lerp(new Color(SKY.top), 0.5);
  const uniforms = {
    uTile: { value: tile.target.texture },
    uTiles: { value: new Vector2(...look.tiles) },
    uWeights: { value: new Vector2(...look.weights) },
    uShown: tile.shown,
    uEdge: { value: look.edge },
    uSheen: { value: look.sheen },
    uSky: { value: new Vector3(sky.r, sky.g, sky.b) },
    uFill: { value: new Color(look.fill) },
    ...(wash ? washUniforms() : {}),
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = withWorldPos(shader.vertexShader)
      .replace('#include <normal_pars_vertex>', centroidNormal(ShaderChunk.normal_pars_vertex))
      .replace('#include <shadowmap_vertex>', SHADOW_AT);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_pars_fragment>', centroidNormal(ShaderChunk.normal_pars_fragment))
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uTile;
uniform vec2 uTiles;
uniform vec2 uWeights;
uniform float uShown;
uniform float uEdge;
uniform float uSheen;
uniform vec3 uSky;
uniform vec3 uFill;
varying vec3 vGardenPos;${wash ? WASH_PARS : ''}`,
      )
      .replace('#include <lights_fragment_begin>', SHADOW)
      .replace('#include <color_fragment>', wash ? SURFACE + washColor(wash) : SURFACE)
      .replace('#include <lights_fragment_end>', wash ? LIGHT + WASH_LIGHT : LIGHT);
    if (!wash) return;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      WASH_ROUGH,
    );
  };
  mat.customProgramCacheKey = () => `origami-slab-granite${wash ? `-${wash}` : ''}`;
  return mat;
}
