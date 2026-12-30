// The garden's sky dome, raked sand and hedge, and the slab's shape. The sand's pattern is laid out
// from world position in the fragment shader; its grain is read from a tile, made in code
// (`sand.ts`). The slab's stone is in `granite.ts`, the rocks' stone and moss in `moss.ts`.
import {
  BackSide,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  MeshStandardMaterial,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { GRAVEL, HEDGE, ROCK, ROCKS, SAND, SKY, SLAB } from './numbers.ts';
import { SUN_OFFSET } from '../view.ts';
import { MARK_PLACE, makeMarkUniforms } from './mark.ts';
import { makeSandTexture } from './sand.ts';

/** Shared GLSL: a hash and two-dimensional value noise in [-1, 1]. */
const NOISE = /* glsl */ `
float gardenHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
/** The isotropic screen-space rate of change of 'v' (fwidth's L1 sum makes a pinwheel). */
float gardenRate(float v) {
  return length(vec2(dFdx(v), dFdy(v)));
}
float gardenNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = gardenHash(i);
  float b = gardenHash(i + vec2(1.0, 0.0));
  float c = gardenHash(i + vec2(0.0, 1.0));
  float d = gardenHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 2.0 - 1.0;
}
`;

/** Passes the world position of a vertex to the fragment shader as `vGardenPos`. */
export function withWorldPos(vertexShader: string): string {
  return vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vGardenPos;')
    .replace(
      '#include <project_vertex>',
      '#include <project_vertex>\nvGardenPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
    );
}

/** The sky dome's sphere: large, but inside the camera's far plane. */
export function makeSkyGeometry(): SphereGeometry {
  return new SphereGeometry(SKY.radius, SKY.widthSegments, SKY.heightSegments);
}

/** A vertical gradient from `sky-horizon` to `sky-top`, by the height of the view direction. */
export function makeSkyMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new Color(SKY.top) },
      uHorizon: { value: new Color(SKY.horizon) },
      uBand: { value: new Vector2(SKY.horizonTo, SKY.topFrom) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vSkyDir;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vSkyDir = world.xyz - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec2 uBand;
      varying vec3 vSkyDir;
      void main() {
        float h = normalize(vSkyDir).y;
        gl_FragColor = vec4(mix(uHorizon, uTop, smoothstep(uBand.x, uBand.y, h)), 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

const GRAVEL_PARS = /* glsl */ `
uniform vec4 uRocks[${ROCKS.length}];
uniform vec4 uRockShade[${ROCKS.length}];
uniform vec4 uGroove;     // period, slope, trough's shade, crest
uniform vec3 uFade;
uniform sampler2D uGrain;
uniform vec2 uWander;
uniform vec3 uRim;
uniform vec3 uMist;
uniform vec3 uFill;
uniform vec2 uMistView;
uniform vec2 uSlabShade[6];
uniform vec2 uSlabSoft;
uniform vec4 uSandGrain;   // turns a tile, tone, tilt, stretch of a scratch
uniform vec2 uSandClump;   // turns a tile, tone
uniform vec4 uSandTurn;    // cosine and sine of the second reading's turn, then of the clumps'
uniform vec2 uSandSecond;  // the second reading's scale, and how softly the two readings mix
uniform vec2 uSandScratch; // tone, tilt
uniform vec2 uSandWarm;    // red and blue
uniform float uSandCalm;
uniform vec2 uWorn;        // how worn, size of a worn patch
uniform vec4 uSlabFoot;    // half width and depth inside the slab's corners, shade, width
uniform sampler2D uMark;   // the name's distance picture
uniform vec2 uMarkRaked;   // the picture's whole scale in meters, rings round the outline
uniform vec4 uMarkLook;    // the bed's edge width and slope, its tone, the mist's lift
uniform float uMarkMist;   // the mist returns over this distance past the outline
varying vec3 vGardenPos;
float gMarkD = 99.0;
float gMarkPool = 0.0;
vec2 gMarkDir = vec2(0.0, 1.0);
${MARK_PLACE}
/** The distance from world (x, z) to the name's outline, meters, inside negative. */
float markDistance(vec2 p) {
  vec2 q = markPlace(p);
  float t = textureLod(uMark, vec2(q.x, -q.y) + 0.5, 0.0).r;
  return t > 0.99 || !markHolds(q) ? 99.0 : (t - 0.5) * uMarkRaked.x;
}
${NOISE}
/** The slope (world x, z) and tone of the grains, read turned by a cosine and sine. */
vec3 sandGrain(vec2 p, vec2 turn, float scale) {
  mat2 m = mat2(turn.x, turn.y, -turn.y, turn.x);
  vec3 g = texture2D(uGrain, (p * m) * scale, uSandCalm).rgb - 0.5;
  return vec3(m * g.xy, g.z);
}
/** The rake's profile and its slope at a phase in periods; 'c' sharpens the crest. */
vec2 sandGroove(float phase, float c) {
  float h = 0.5 - 0.5 * cos(6.2831853 * phase);
  return vec2(mix(h, h * h, c), sin(6.2831853 * phase) * (1.0 - c + 2.0 * c * h));
}
/** Signed distance from world (x, z) to the six-cornered outline in uSlabShade, inside negative. */
float slabShadeDistance(vec2 p) {
  float d = dot(p - uSlabShade[0], p - uSlabShade[0]);
  float s = 1.0;
  for (int i = 0, j = 5; i < 6; j = i, i++) {
    vec2 e = uSlabShade[j] - uSlabShade[i];
    vec2 w = p - uSlabShade[i];
    vec2 b = w - e * clamp(dot(w, e) / max(dot(e, e), 1e-12), 0.0, 1.0);
    d = min(d, dot(b, b));
    bvec3 c = bvec3(p.y >= uSlabShade[i].y, p.y < uSlabShade[j].y, e.x * w.y > e.y * w.x);
    if (all(c) || all(not(c))) s = -s;
  }
  return s * sqrt(d);
}
/**
 * The raked pattern at world (x, z): phase in periods, the unit direction it grows in, how far the
 * rings round a rock have taken over from the lines, and the distance from that rock's middle.
 */
void gravelPhase(vec2 p, out float phase, out vec2 dir, out float ring, out float reach) {
  phase = p.y / uGroove.x;
  dir = vec2(0.0, 1.0);
  ring = 0.0;
  reach = 1.0;
  for (int i = 0; i < ${ROCKS.length}; i++) {
    vec2 d = p - uRocks[i].xy;
    float r = length(d);
    float outer = uRocks[i].z + uRocks[i].w * uGroove.x;
    float w = 1.0 - smoothstep(outer - uFade.z * uGroove.x, outer, r);
    if (uRocks[i].w > 0.0 && w > ring) {
      ring = w;
      phase = (r - uRocks[i].z) / uGroove.x;
      dir = d / max(r, 1e-4);
      reach = max(r, 0.01);
    }
  }
  // Sand outside the picture reads nothing of the word, and costs what it did without it.
  if (uMarkShown > 0.0 && markHolds(markPlace(p))) {
    float e = 0.004 * min(1.0, uMarkEye.x);
    vec2 g = vec2(
      markDistance(p + vec2(e, 0.0)) - markDistance(p - vec2(e, 0.0)),
      markDistance(p + vec2(0.0, e)) - markDistance(p - vec2(0.0, e))
    );
    gMarkD = markDistance(p);
    gMarkDir = g / max(length(g), 1e-5);
    // The air is clear over the strokes and their rings only, and the mist is back a reach past
    // the outline: a pool over the whole word reads as a shadow on the sand.
    gMarkPool = 1.0 - smoothstep(0.0, uMarkMist, gMarkD);
    float outer = uMarkRaked.y * uGroove.x;
    float w = uMarkShown * (1.0 - smoothstep(outer - uFade.z * uGroove.x, outer, gMarkD));
    if (w > ring) {
      ring = w;
      phase = gMarkD / uGroove.x;
      dir = gMarkDir;
      reach = 4.0;
    }
  }
}
`;

const GRAVEL_COLOR = /* glsl */ `#include <color_fragment>
  float gPhase;
  vec2 gDir;
  float gRing;
  float gReach;
  vec2 gPlace = vGardenPos.xz;
  gravelPhase(gPlace, gPhase, gDir, gRing, gReach);
  // The rake was drawn by hand: its lines wander a little.
  float gBend = gardenNoise(gPlace / uWander.y);
  float gWander = gBend * uWander.x;
  gPhase += gWander;
  float gLine = gPlace.y / uGroove.x + gWander;
  // Each pattern fades out where its grooves are narrower than a few pixels, and wind and dew have
  // settled the lines, more in some places than in others.
  float gWorn = 1.0 - uWorn.x * smoothstep(-0.35, 0.75, gardenNoise(gPlace.yx / uWorn.y + 7.3));
  vec2 gFade = gWorn
    * (1.0 - smoothstep(uFade.xx, uFade.yy, vec2(gardenRate(gPhase), gardenRate(gLine))));
  // The name's bed is pressed flat: no grooves in it, and a sloped edge all round.
  float gBedT = clamp(gMarkD / uMarkLook.x + 1.0, 0.0, 1.0);
  float gBed = uMarkShown * (1.0 - gBedT * gBedT * (3.0 - 2.0 * gBedT));
  gFade.x *= 1.0 - gBed;
  vec2 gGrooveRing = sandGroove(gPhase, uGroove.w);
  vec2 gGrooveLine = sandGroove(gLine, uGroove.w);
  float gHeight = mix(mix(0.5, gGrooveLine.x, gFade.y), mix(0.5, gGrooveRing.x, gFade.x), gRing);
  float gSlopeLine = gGrooveLine.y * gFade.y * uGroove.y;
  float gSlopeRing = gGrooveRing.y * gFade.x * uGroove.y;

  // The rake's fine scratches: the grain drawn out along the rake, straight or round a rock. The
  // angle round a rock jumps by a turn on one side of it, so its rate of change is worked out here.
  vec2 gAlong = vec2(gPlace.x / uSandGrain.w, gLine * uGroove.x) * uSandGrain.x;
  vec2 gRound = vec2(atan(gDir.y, gDir.x) / 3.14159265, gPhase * uGroove.x * uSandGrain.x);
  vec2 gAcross = vec2(-gDir.y, gDir.x) / (3.14159265 * gReach);
  vec2 gRoundX = vec2(dot(gAcross, dFdx(gPlace)), dFdx(gPhase) * uGroove.x * uSandGrain.x);
  vec2 gRoundY = vec2(dot(gAcross, dFdy(gPlace)), dFdy(gPhase) * uGroove.x * uSandGrain.x);
  vec2 gAlongX = dFdx(gAlong);
  vec2 gAlongY = dFdy(gAlong);
  bool gIn = gRing > 0.5;
  vec2 gScratch = textureGrad(
    uGrain, gIn ? gRound : gAlong, gIn ? gRoundX : gAlongX, gIn ? gRoundY : gAlongY
  ).gb - 0.5;
  float gRidge = gScratch.x * 2.0 * uSandScratch.y * gWorn * (1.0 - 0.7 * gBed);
  vec2 gSlope = mix(vec2(0.0, gSlopeLine + gRidge), gDir * (gSlopeRing + gRidge), gRing);
  gSlope += gMarkDir * (uMarkShown * uMarkLook.y * 6.0 * gBedT * (1.0 - gBedT));

  // The grains, read twice, the second time turned and larger: one or the other shows, patch by
  // patch, so that no repeat does.
  vec3 gGrain = mix(
    sandGrain(gPlace, vec2(1.0, 0.0), uSandGrain.x),
    sandGrain(gPlace, uSandTurn.xy, uSandGrain.x * uSandSecond.x),
    smoothstep(-uSandSecond.y, uSandSecond.y, gBend)
  ) * 2.0;
  gSlope += gGrain.xy * uSandGrain.z;
  // The clumps: smooth and slow, turned so that their rows do not follow the rake.
  mat2 gTurn = mat2(uSandTurn.z, uSandTurn.w, -uSandTurn.w, uSandTurn.z);
  float gClump = texture2D(uGrain, gTurn * gPlace * uSandClump.x).a;
  float gTone = gScratch.y * uSandScratch.x + gGrain.z * uSandGrain.y
    + (gClump - 0.5) * 2.0 * uSandClump.y;

  // Each rock's soft shade, laid away from the sun.
  float gShade = 0.0;
  for (int i = 0; i < ${ROCKS.length}; i++) {
    float sd = length(gPlace - uRockShade[i].xy);
    gShade = max(gShade, uRockShade[i].w * (1.0 - smoothstep(0.0, uRockShade[i].z, sd)));
  }
  // The slab sits in the sand: less sky reaches the ground at its foot.
  float gNear = max(length(max(abs(gPlace) - uSlabFoot.xy, 0.0)) - uSlabSoft.x, 0.0);
  float gFoot = 1.0 - uSlabFoot.z * exp(-gNear / uSlabFoot.w);
  diffuseColor.rgb *= (1.0 - uGroove.z * (1.0 - gHeight)) * (1.0 + gTone) * (1.0 - gShade) * gFoot;
  diffuseColor.rgb *= 1.0 - uMarkLook.z * gBed;
  // Pale grains are a little warm, dark ones a little cool.
  diffuseColor.rgb *= 1.0 + vec3(uSandWarm.x, 0.0, uSandWarm.y) * gGrain.z * uSandGrain.y;`;

// Away from the slab, and away from the eye, the gravel melts into the fog color (the mist), each
// rock's shade kept on it; and the rim melts into it wholly, so the disc's edge never shows against the sky.
const GRAVEL_FOG = /* glsl */ `#include <fog_fragment>
  #ifdef USE_FOG
  float gFar = length(vGardenPos.xz);
  float gMist = uMist.z * max(
    smoothstep(uMist.x, uMist.y, gFar),
    smoothstep(uMistView.x, uMistView.y, vFogDepth)
  );
  gMist *= 1.0 - uMarkShown * uMarkLook.w * gMarkPool;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * (1.0 - gShade), gMist);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(uRim.x, uRim.y, gFar));
  #endif`;

// The sky's fill reaches the gravel through its tint (`GRAVEL.fillTint`).
// And the slab's shade: inside the outline of its shadow the sun does not reach the gravel.
const GRAVEL_FILL = /* glsl */ `#include <lights_fragment_end>
  reflectedLight.indirectDiffuse *= uFill;
  float gSun = smoothstep(-uSlabSoft.y, uSlabSoft.y, slabShadeDistance(vGardenPos.xz) - uSlabSoft.x);
  reflectedLight.directDiffuse *= gSun;
  reflectedLight.directSpecular *= gSun;`;

const GRAVEL_NORMAL = /* glsl */ `#include <normal_fragment_maps>
  normal = normalize((viewMatrix * vec4(normalize(vec3(-gSlope.x, 1.0, -gSlope.y)), 0.0)).xyz);`;

/**
 * A rock's shade on the gravel as (x, z, radius, strength): a disc centered away from the sun by a
 * share of the rock's height, reaching past the footprint by another share of it.
 */
function rockShade(r: (typeof ROCKS)[number]): Vector4 {
  const away = Math.hypot(SUN_OFFSET[0], SUN_OFFSET[2]);
  const k = (ROCK.reach * r.height) / away;
  return new Vector4(
    r.at[0] - SUN_OFFSET[0] * k,
    r.at[1] - SUN_OFFSET[2] * k,
    r.radius + ROCK.spread * r.height,
    ROCK.shade,
  );
}

/**
 * The outline of the slab's shadow on the gravel, world (x, z): the slab's footprint and the same
 * footprint carried away from the sun by the shadow of the slab's height, joined. The corners
 * are those of the footprint without its rounding; the shader rounds them again. Returned as
 * six corners in order, and assumes the sun stands off both of the slab's axes.
 */
export function slabShade(): Vector2[] {
  const a = SLAB.width / 2 - SLAB.cornerRadius;
  const b = SLAB.depth / 2 - SLAB.cornerRadius;
  const k = SLAB.height / SUN_OFFSET[1];
  const vx = -SUN_OFFSET[0] * k;
  const vz = -SUN_OFFSET[2] * k;
  const sx = Math.sign(vx);
  const sz = Math.sign(vz);
  return [
    new Vector2(-sx * a, -sz * b),
    new Vector2(sx * a, -sz * b),
    new Vector2(sx * a + vx, -sz * b + vz),
    new Vector2(sx * a + vx, sz * b + vz),
    new Vector2(-sx * a + vx, sz * b + vz),
    new Vector2(-sx * a, sz * b),
  ];
}

/** The cosine and sine of an angle in degrees. */
function turn(deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [Math.cos(a), Math.sin(a)];
}

/**
 * The raked sand: a standard material (so the sun, the paper's shadow and the fog apply as
 * usual) whose color and normal follow the raked pattern and the grain, and which paints the
 * slab's shade and the name pressed into it (`mark.ts`). Disposing of it disposes of the grain's
 * texture and the word's picture.
 */
export function makeGravelMaterial(): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({
    color: GRAVEL.color,
    roughness: GRAVEL.roughness,
    metalness: 0,
  });
  const grain = makeSandTexture();
  const mark = makeMarkUniforms();
  mat.userData = { mark };
  mat.addEventListener('dispose', () => {
    grain.dispose();
    mark.uMark.value.dispose();
  });
  const uniforms = {
    uRocks: {
      value: ROCKS.map((r) => new Vector4(r.at[0], r.at[1], r.radius, r.rings)),
    },
    uGroove: {
      value: new Vector4(GRAVEL.period, GRAVEL.grooveSlope, GRAVEL.troughShade, GRAVEL.crest),
    },
    uFade: { value: new Vector3(GRAVEL.fadeFrom, GRAVEL.fadeTo, GRAVEL.ringBlend) },
    uWorn: { value: new Vector2(GRAVEL.worn, GRAVEL.wornCell) },
    uGrain: { value: grain },
    uSandGrain: {
      value: new Vector4(
        1 / (SAND.texel * SAND.tileSize),
        SAND.tone,
        SAND.tilt,
        SAND.scratchStretch,
      ),
    },
    uSandClump: {
      value: new Vector2(1 / (SAND.clumpTexel * SAND.tileSize), SAND.clumpTone),
    },
    uSandTurn: { value: new Vector4(...turn(SAND.secondTurnDeg), ...turn(SAND.clumpTurnDeg)) },
    uSandSecond: { value: new Vector2(SAND.secondScale, SAND.mix) },
    uSandScratch: { value: new Vector2(SAND.scratchTone, SAND.scratchTilt) },
    uSandWarm: { value: new Vector2(...SAND.warmth) },
    uSandCalm: { value: SAND.calm },
    uSlabFoot: {
      value: new Vector4(
        SLAB.width / 2 - SLAB.cornerRadius,
        SLAB.depth / 2 - SLAB.cornerRadius,
        GRAVEL.footShade,
        GRAVEL.footWidth,
      ),
    },
    uWander: { value: new Vector2(GRAVEL.wander / GRAVEL.period, GRAVEL.wanderCell) },
    uRim: { value: new Vector3(GRAVEL.radius * GRAVEL.rimFadeFrom, GRAVEL.radius, 0) },
    uMist: { value: new Vector3(GRAVEL.mistFrom, GRAVEL.mistTo, GRAVEL.mist) },
    uFill: { value: new Color(GRAVEL.fillTint) },
    uMistView: { value: new Vector2(GRAVEL.mistViewFrom, GRAVEL.mistViewTo) },
    uRockShade: { value: ROCKS.map((r) => rockShade(r)) },
    uSlabShade: { value: slabShade() },
    uSlabSoft: { value: new Vector2(SLAB.cornerRadius, GRAVEL.slabShadeSoft / 2) },
    ...mark,
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = withWorldPos(shader.vertexShader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${GRAVEL_PARS}`)
      .replace('#include <color_fragment>', GRAVEL_COLOR)
      .replace('#include <normal_fragment_maps>', GRAVEL_NORMAL)
      .replace('#include <lights_fragment_end>', GRAVEL_FILL)
      .replace('#include <fog_fragment>', GRAVEL_FOG);
  };
  mat.customProgramCacheKey = () => 'origami-gravel';
  return mat;
}

/** The word's uniforms of a material made by `makeGravelMaterial`. */
export const markOf = (mat: MeshStandardMaterial): ReturnType<typeof makeMarkUniforms> =>
  (mat.userData as { mark: ReturnType<typeof makeMarkUniforms> }).mark;

/**
 * The slab: a rounded rectangle seen from above, upright sides, and a narrow rounded edge where
 * they meet the flat top. Centered on its height, so its top is at y = 0 once placed half its
 * height down. Rings of the outline, from the foot up the side and over the edge, then the top as
 * a fan. It has no underside: it stands on the gravel.
 */
export function makeSlabGeometry(): BufferGeometry {
  const { width, height, depth, cornerRadius, cornerSegments, edgeRadius, edgeSegments } = SLAB;
  // The outline, counterclockwise from above: each corner's center and the way out from it.
  const outline: { cx: number; cz: number; nx: number; nz: number }[] = [];
  for (let corner = 0; corner < 4; corner++) {
    const sx = corner === 0 || corner === 3 ? 1 : -1;
    const sz = corner < 2 ? -1 : 1;
    for (let k = 0; k <= cornerSegments; k++) {
      const a = ((corner + k / cornerSegments) * Math.PI) / 2;
      outline.push({
        cx: sx * (width / 2 - cornerRadius),
        cz: sz * (depth / 2 - cornerRadius),
        nx: Math.cos(a),
        nz: -Math.sin(a),
      });
    }
  }
  const position: number[] = [];
  const normal: number[] = [];
  const ring = (y: number, reach: number, tilt: number) => {
    for (const { cx, cz, nx, nz } of outline) {
      position.push(cx + nx * reach, y, cz + nz * reach);
      normal.push(nx * Math.cos(tilt), Math.sin(tilt), nz * Math.cos(tilt));
    }
  };
  ring(-height / 2, cornerRadius, 0);
  for (let k = 0; k <= edgeSegments; k++) {
    const tilt = ((k / edgeSegments) * Math.PI) / 2;
    ring(
      height / 2 - edgeRadius * (1 - Math.sin(tilt)),
      cornerRadius - edgeRadius * (1 - Math.cos(tilt)),
      tilt,
    );
  }
  const n = outline.length;
  const index: number[] = [];
  for (let r = 0; r <= edgeSegments; r++) {
    for (let i = 0; i < n; i++) {
      const a = r * n + i;
      const b = r * n + ((i + 1) % n);
      index.push(a, b, b + n, a, b + n, a + n);
    }
  }
  const top = (edgeSegments + 1) * n;
  const middle = position.length / 3;
  position.push(0, height / 2, 0);
  normal.push(0, 1, 0);
  for (let i = 0; i < n; i++) index.push(middle, top + i, top + ((i + 1) % n));
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  geometry.setIndex(index);
  return geometry;
}

/**
 * three's declaration of the normal, read where the triangle covers the pixel and not at the
 * pixel's middle. Seen edge-on from a low view, the slab's narrow far edge covers slivers of its
 * pixels; read at the middle, outside the triangle, the normal swung on past the edge's own and
 * drew dark dots that crawled along it as the camera moved.
 */
export const centroidNormal = (chunk: string): string =>
  chunk.replace('varying vec3 vNormal', 'centroid varying vec3 vNormal');

/** The hedge: its two greens as vertex colors, fully rough, fogged like the rest. */
export function makeHedgeMaterial(): MeshStandardMaterial {
  return new MeshStandardMaterial({ vertexColors: true, roughness: HEDGE.roughness, metalness: 0 });
}
