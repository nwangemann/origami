// The rocks' stone and moss. The stone's color comes from the vertices, with a fine grain and a trace
// of pale lichen; the moss grows in cushions, each a dome of its own.
import { Color, MeshStandardMaterial, Vector2, Vector3, Vector4 } from 'three';
import { MOSS, ROCK, SAND } from './numbers.ts';
import { makeSandTexture } from './sand.ts';

/** Shared GLSL for both shaders: the hash behind every pattern here. */
const HASH = /* glsl */ `
/** Four numbers in [0, 1) from four whole ones. */
vec4 stoneHash(vec4 n) {
  vec4 p = fract(n * 0.1031);
  p *= p + 33.33;
  return fract(p * (p + p));
}
`;

/**
 * Shared GLSL for the stone: value noise in [-1, 1] over all three axes. A two-dimensional pattern
 * laid over (x, z) and height is drawn out into streaks on every face that leans the wrong way.
 */
const STONE_NOISE = /* glsl */ `
/** The noise in w, and its slope in xyz. */
vec4 stoneNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  vec3 du = 6.0 * f * (1.0 - f);
  // The cell's eight corners, numbered row by row: four near along z, four far.
  vec4 n = dot(i, vec3(1.0, 157.0, 113.0)) + vec4(0.0, 1.0, 157.0, 158.0);
  vec4 a = stoneHash(n);
  vec4 b = stoneHash(n + 113.0);
  vec4 c = mix(a, b, u.z);
  vec4 d = b - a;
  vec2 e = mix(c.xz, c.yw, u.x);
  vec3 slope = vec3(
    mix(c.y - c.x, c.w - c.z, u.y),
    e.y - e.x,
    mix(mix(d.x, d.y, u.x), mix(d.z, d.w, u.x), u.y)
  );
  return vec4(slope * du * 2.0, mix(e.x, e.y, u.y) * 2.0 - 1.0);
}
/** A turn, so that no face of a rock lies along the noise's cells, whose rows would show. */
const mat3 stoneTurn = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
/** The noise and its slope at cell size 'cell', faded out where a cell nears a pixel in size. */
vec4 stoneGrain(vec3 p, float cell) {
  vec3 q = stoneTurn * p / cell;
  float w = max(length(fwidth(q)), 1e-4);
  vec4 n = stoneNoise(q) * (1.0 - smoothstep(0.5, 1.0, w));
  return vec4(n.xyz * stoneTurn, n.w);
}
/** The rate of change of 'v' across the screen, for an edge about a pixel soft. */
float stoneRate(float v) {
  return length(vec2(dFdx(v), dFdy(v)));
}
`;

/**
 * Shared GLSL for both shaders: the cushions' height over the stone at a place in footprint radii
 * (w), and its slope (xyz). A dome stands about a point in each cell of a grid; the highest shows.
 * No dome reaches farther than the eight cells round a place, so the height never jumps.
 */
const CUSHIONS = /* glsl */ `
uniform vec2 uDomeCells;
uniform vec2 uDomeHeights;
uniform vec3 uDomeRadius; // from, to, how far one melts into another
vec4 domes(vec3 place, float cell) {
  vec3 q = place / cell;
  vec3 i = floor(q - 0.5);
  vec4 top = vec4(0.0);
  for (int k = 0; k < 8; k++) {
    vec3 c = i + vec3(k & 1, (k >> 1) & 1, k >> 2);
    vec4 h = stoneHash(dot(c, vec3(1.0, 157.0, 113.0)) + vec4(0.0, 1031.0, 2063.0, 4099.0));
    vec3 d = q - (c + 0.25 + 0.5 * h.xyz);
    float r = mix(uDomeRadius.x, uDomeRadius.y, h.w);
    float up = 1.0 - dot(d, d) / (r * r);
    // The higher shows, the two run together where they are nearly level.
    float t = clamp(0.5 + 0.5 * (up - top.w) / uDomeRadius.z, 0.0, 1.0);
    top = mix(top, vec4(d * (-2.0 / (r * r * cell)), up), t);
    top.w += uDomeRadius.z * t * (1.0 - t);
  }
  return top;
}
/**
 * Both sizes of dome together, wide ones and narrow ones between them: the slope and height of the
 * moss's surface, and how far up its own dome a place is (0 to 1). 'fine' levels a size out.
 */
vec4 cushions(vec3 place, vec2 fine, out float up) {
  vec4 a = domes(place, uDomeCells.x);
  vec4 b = domes(place + 3.7, uDomeCells.y);
  a = mix(vec4(0.0, 0.0, 0.0, 0.5), a, fine.x);
  b = mix(vec4(0.0, 0.0, 0.0, 0.5), b, fine.y);
  float t = smoothstep(
    -0.5, 0.5, (b.w * uDomeHeights.y - a.w * uDomeHeights.x) / (uDomeRadius.z * uDomeHeights.x)
  );
  up = mix(a.w, b.w, t);
  return mix(a * uDomeHeights.x, b * uDomeHeights.y, t);
}
`;

const COLOR = /* glsl */ `#include <color_fragment>
  // Sizes are shares of a rock's own footprint. The grains' slope and tone are read from three
  // sides and mixed by the way the face looks.
  vec3 rPlace = vGardenPos * vMoss.z;
  vec3 rSide = inverseTransformDirection(normalize(vNormal), viewMatrix);
  rSide *= rSide;
  rSide *= rSide;
  rSide /= rSide.x + rSide.y + rSide.z;
  vec3 rTileX = texture2D(uTips, rPlace.zy * uTipLook.x, uTipLook.y).rgb - 0.5;
  vec3 rTileY = texture2D(uTips, rPlace.xz * uTipLook.x + 0.37, uTipLook.y).rgb - 0.5;
  vec3 rTileZ = texture2D(uTips, rPlace.xy * uTipLook.x + 0.71, uTipLook.y).rgb - 0.5;
  vec3 rGrainSlope = 2.0 * (rSide.x * vec3(0.0, rTileX.g, rTileX.r)
    + rSide.y * vec3(rTileY.r, 0.0, rTileY.g) + rSide.z * vec3(rTileZ.r, rTileZ.g, 0.0));
  float rGrain = 2.0 * dot(rSide, vec3(rTileX.b, rTileY.b, rTileZ.b));

  // Two sizes of cushion, each leveled out where its cells near a pixel in size.
  vec2 rWide = length(fwidth(rPlace)) / uDomeCells;
  vec2 rFine = 1.0 - smoothstep(uDomeFade.xx, uDomeFade.yy, rWide);
  float rUp = 0.5;
  vec4 rMound = vec4(0.0);
  // Bare stone is spared the search for domes; their say in the moss's edge begins with the moss.
  if (vMoss.x > 0.0) rMound = cushions(rPlace, rFine, rUp);
  float rLobe = stoneGrain(rPlace, uMossEdge.x).w;

  // How far into the moss: its edge follows lobes, and the round sides of the cushions.
  float rDeep = vMoss.x - 0.5 + rLobe * uMossEdge.y + (rUp - 0.5) * uMossEdge.z * min(vMoss.x * 5.0, 1.0);
  float rSoft = max(stoneRate(rDeep), uMossEdge.w);
  float rMoss = smoothstep(-rSoft, rSoft, rDeep);

  // The stone: its grain, lichen in thin spots, and a damp foot along the moss.
  float rFoot = uMossFoot.x * smoothstep(-uMossFoot.y, 0.0, rDeep);
  vec3 rStone = diffuseColor.rgb
    * (1.0 + stoneGrain(vGardenPos, uRockGrain.x).w * uRockGrain.y + rGrain * uRockGrain.z);
  float rSpot = stoneGrain(rPlace + 1.3, uLichen.x).w + rGrain * 0.3;
  rStone = mix(rStone, uLichenColor, uLichen.z * smoothstep(0.0, 0.15, rSpot - uLichen.y));
  rStone *= 1.0 - rFoot;

  // The moss: dark in the hollows, pale over the crowns, and lighter at each tip.
  float rLight = rUp + rLobe * uMossLook.x + rGrain * uMossLook.y;
  vec3 rGreen = mix(uMossDeep, uMossMid, smoothstep(0.08, 0.5, rLight));
  // Seen along its face the moss is all tips: a soft pale rim.
  float rAlong = 1.0 - saturate(dot(normalize(vNormal), normalize(vViewPosition)));
  rGreen = mix(rGreen, uMossTip, min(smoothstep(0.5, 1.2, rLight) + uMossLook.w * rAlong * rAlong, 1.0));
  diffuseColor.rgb = mix(rStone, rGreen, rMoss);`;

const NORMAL = /* glsl */ `#include <normal_fragment_maps>
  vec3 rSlope = mix(
    rGrainSlope * uRockGrain.w,
    rMound.xyz + rGrainSlope * uMossLook.z,
    rMoss
  );
  vec3 rTilt = (viewMatrix * vec4(rSlope, 0.0)).xyz;
  normal = normalize(normal - rTilt + normal * dot(rTilt, normal));`;

/**
 * Stone and moss: how far each vertex is into the moss comes with it (`aMoss`); the moss's edge,
 * cushions and tips are decided for each pixel, and the vertex shader lifts the outline by the same
 * cushions. Disposing of it disposes of its texture.
 */
export function makeRockMaterial(): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({
    vertexColors: true,
    roughness: ROCK.roughness,
    metalness: 0,
  });
  const tips = makeSandTexture();
  mat.addEventListener('dispose', () => tips.dispose());
  const uniforms = {
    uDomeCells: { value: new Vector2(...MOSS.cells) },
    uDomeHeights: { value: new Vector2(...MOSS.heights) },
    uDomeRadius: { value: new Vector3(...MOSS.domeRadius, MOSS.melt) },
    uDomeFade: { value: new Vector2(...MOSS.fade) },
    uTips: { value: tips },
    uTipLook: { value: new Vector2(1 / (MOSS.tipTexel * SAND.tileSize), MOSS.calm) },
    uRockGrain: {
      value: new Vector4(ROCK.grainCell, ROCK.grainWeight, MOSS.stoneTone, MOSS.stoneTilt),
    },
    uMossEdge: { value: new Vector4(MOSS.lobe, MOSS.lobeRag, MOSS.cushionRag, MOSS.soft) },
    uMossFoot: { value: new Vector2(MOSS.footShade, MOSS.footWidth) },
    uMossLook: { value: new Vector4(MOSS.lobeTone, MOSS.tipTone, MOSS.tipTilt, MOSS.rim) },
    uMossDeep: { value: new Color(MOSS.deep) },
    uMossMid: { value: new Color(MOSS.mid) },
    uMossTip: { value: new Color(MOSS.tip) },
    uLichen: { value: new Vector3(MOSS.lichenCell, MOSS.lichenFrom, MOSS.lichenAmount) },
    uLichenColor: { value: new Color(MOSS.lichen) },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec3 aMoss;
varying vec3 vMoss;
varying vec3 vGardenPos;
${HASH}${CUSHIONS}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  // The pattern is laid over the bare stone; the cushions then lift the outline.
  vMoss = aMoss;
  vGardenPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  float rRise = smoothstep(0.35, 0.65, aMoss.x);
  float rUp;
  if (rRise > 0.0) rRise *= cushions(vGardenPos * aMoss.z, vec2(1.0), rUp).w;
  transformed += objectNormal * rRise / aMoss.z;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec2 uDomeFade;
uniform sampler2D uTips;
uniform vec2 uTipLook; // turns a footprint radius, mipmap levels softer
uniform vec4 uRockGrain;
uniform vec4 uMossEdge;
uniform vec2 uMossFoot;
uniform vec4 uMossLook;
uniform vec3 uMossDeep;
uniform vec3 uMossMid;
uniform vec3 uMossTip;
uniform vec3 uLichen;
uniform vec3 uLichenColor;
varying vec3 vGardenPos;
varying vec3 vMoss;
${HASH}${STONE_NOISE}${CUSHIONS}`,
      )
      .replace('#include <color_fragment>', COLOR)
      .replace('#include <normal_fragment_maps>', NORMAL);
  };
  mat.customProgramCacheKey = () => 'origami-rock';
  return mat;
}
