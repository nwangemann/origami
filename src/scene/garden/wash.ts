// Water on the slab: freshly washed as the sheet arrives, it dries while the model folds itself.
// A small field, made in code, says at which share of the fold each point of the slab is dry, and
// the slab's shader compares it with the share: the same share always gives the same picture. The
// water mirrors the garden behind the slab, from one small picture of it taken from the slab's top.
import {
  DataTexture,
  DataUtils,
  FramebufferTexture,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  PerspectiveCamera,
  RGBAFormat,
  Vector2,
  Vector3,
  Vector4,
  type Camera,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { tallShare } from '../landingViews.ts';
import { CAMERA, SUN_OFFSET } from '../view.ts';
import { SLAB, WASH } from './numbers.ts';
import { shownProgress, stoneDry } from '../../state/passage.ts';
import { reducedMotion } from '../../state/reducedMotion.ts';
import { fbm3, smoothstep } from './noise.ts';

/** How much of the water is drawn: all of it, or the damp and a plain mirror. */
export type WashWay = 'full' | 'plain';

const share = { value: 1 };
/** How much of the film of water this screen's shape shows: none on an upright phone. */
const film = { value: 1 };
const mirror = { value: null as FramebufferTexture | null };
/** The shape of the screen the mirrored picture was taken for. */
let takenAt = 0;
/** Stops listening for the loss of the mirrored picture. */
let unwatch: (() => void) | null = null;
const mirrorView = { value: new Matrix4() };

/** Follows the playhead; with reduced motion the stone is dry throughout. */
export function tendWash(gl: WebGLRenderer, scene: Scene, view: Camera): void {
  share.value = reducedMotion() ? 1 : Math.max(shownProgress(), stoneDry());
  if (share.value >= WASH.gone || !(view instanceof PerspectiveCamera)) return;
  // An upright phone looks down on the slab, where water mirrors plain sky and reads as a pale
  // patch: there the stone is only damp. It follows the views' own blend, so a turn changes both.
  film.value = 1 - tallShare(view.aspect);
  // A turned phone sees another part of the garden in the water.
  if (!mirror.value || takenAt !== view.aspect) takeMirror(gl, scene, view);
}

/** The stone is dry, and the mirrored picture is dropped, when the page that washed it is gone. */
export function endWash(): void {
  share.value = 1;
  unwatch?.();
  unwatch = null;
  mirror.value?.dispose();
  mirror.value = null;
}

/** The mark on what the water mirrors: things that stand still behind the slab. */
export const MIRRORED = { mirrored: true } as const;

function isMirrored(o: Object3D | null): boolean {
  for (let q = o; q; q = q.parent) if (q.userData.mirrored) return true;
  return false;
}

/** Half the height of a view `deg` degrees high, a meter off. */
const half = (deg: number) => Math.tan((deg * Math.PI) / 360);

/** Turns the mirror's camera to look from the slab's top, `azimuthDeg` as for the page's camera. */
function look(camera: PerspectiveCamera, azimuthDeg: number): void {
  const az = (azimuthDeg * Math.PI) / 180;
  const el = (WASH.mirrorElevationDeg * Math.PI) / 180;
  const y = WASH.mirrorEye;
  camera.position.set(0, y, 0);
  camera.lookAt(-Math.sin(az) * Math.cos(el), y + Math.sin(el), -Math.cos(az) * Math.cos(el));
  camera.updateMatrixWorld();
}

/**
 * The garden behind the slab as its top sees it, drawn into a corner of the canvas and copied from
 * there, so that no shader is compiled twice. The frame's own drawing follows and covers it.
 */
function takeMirror(gl: WebGLRenderer, scene: Scene, view: PerspectiveCamera): void {
  // As wide as the view and its turn, so that a narrow screen gets more pixels a degree, and no
  // larger than the canvas it is drawn on.
  const across = (Math.atan(half(view.fov) * view.aspect) * 360) / Math.PI + WASH.mirrorTurnDeg;
  const aspect = half(across) / half(WASH.mirrorFov);
  const w = Math.round(Math.min(WASH.mirrorPx, gl.domElement.width, gl.domElement.height * aspect));
  const h = Math.floor(w / aspect);
  const camera = new PerspectiveCamera(WASH.mirrorFov, aspect, CAMERA.near, CAMERA.far);
  look(camera, WASH.mirrorAzimuthDeg + WASH.mirrorAsideDeg);
  const hidden: Object3D[] = [];
  scene.traverseVisible((o) => {
    if ('isMesh' in o && !isMirrored(o)) hidden.push(o);
  });
  for (const o of hidden) o.visible = false;
  const was = gl.getViewport(new Vector4());
  const shadows = gl.shadowMap.autoUpdate;
  gl.shadowMap.autoUpdate = false;
  const px = gl.getPixelRatio();
  gl.setViewport(0, 0, w / px, h / px);
  gl.render(scene, camera);
  const texture = new FramebufferTexture(w, h);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  gl.copyFramebufferToTexture(texture);
  gl.setViewport(was);
  gl.shadowMap.autoUpdate = shadows;
  for (const o of hidden) o.visible = true;
  mirror.value?.dispose();
  mirror.value = texture;
  // A lost context loses the picture: the next wet frame takes another.
  const canvas = gl.domElement;
  const lost = () => {
    mirror.value = null;
  };
  unwatch?.();
  canvas.addEventListener('webglcontextrestored', lost, { once: true });
  unwatch = () => canvas.removeEventListener('webglcontextrestored', lost);
  takenAt = view.aspect;
  look(camera, WASH.mirrorAzimuthDeg);
  mirrorView.value
    .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1)
    .multiply(camera.projectionMatrix)
    .multiply(camera.matrixWorldInverse);
}

let field: DataTexture | null = null;

/** When each point is dry (r), a slow unevenness (g), and how fast r rises along x and z (b, a). */
function washField(): DataTexture {
  if (field) return field;
  const [w, h] = WASH.size;
  const time = new Float32Array(w * h);
  const data = new Uint16Array(w * h * 4);
  const dx = WASH.span[0] / w;
  const dz = WASH.span[1] / h;
  const [first, last] = WASH.dryAt;
  for (let j = 0, k = 0; j < h; j++) {
    for (let i = 0; i < w; i++, k++) {
      const x = (i + 0.5) * dx - WASH.span[0] / 2;
      const z = (j + 0.5) * dz - WASH.span[1] / 2;
      const lobes = fbm3(x * WASH.lobeRate + 3, 0.5, z * WASH.lobeRate, 21, 2, 0.45);
      const slow = fbm3(x * WASH.bayRate + 9, 5.5, z * WASH.bayRate, 61, 2, 0.5);
      // 1 at the middle of a side, 1.41 at a corner.
      const out = Math.hypot((2 * x) / SLAB.width, (2 * z) / SLAB.depth);
      const t =
        first +
        (last - first) * smoothstep(WASH.corner[0], WASH.corner[1], out) +
        x * WASH.lean[0] +
        z * WASH.lean[1] +
        WASH.lobes * lobes;
      // Never damp near the paper: the time falls away there, at a distance that wanders.
      const bay = WASH.dryRadius + WASH.dryWander * smoothstep(-0.6, 0.6, slow + 0.6 * lobes);
      time[k] = Math.max(-0.5, Math.min(t, (Math.hypot(x, z) - bay) * WASH.rise, 1.2));
      const pools = fbm3(x * WASH.poolRate, 9.5, z * WASH.poolRate + 4, 83, 2, 0.4);
      data[k * 4 + 1] = DataUtils.toHalfFloat(pools);
    }
  }
  for (let j = 0, k = 0; j < h; j++) {
    for (let i = 0; i < w; i++, k++) {
      const l = i > 0 ? k - 1 : k;
      const r = i < w - 1 ? k + 1 : k;
      const u = j > 0 ? k - w : k;
      const d = j < h - 1 ? k + w : k;
      data[k * 4] = DataUtils.toHalfFloat(time[k]!);
      data[k * 4 + 2] = DataUtils.toHalfFloat((time[r]! - time[l]!) / ((r - l) * dx));
      data[k * 4 + 3] = DataUtils.toHalfFloat((time[d]! - time[u]!) / (((d - u) / w) * dz));
    }
  }
  field = new DataTexture(data, w, h, RGBAFormat, HalfFloatType);
  field.magFilter = LinearFilter;
  field.minFilter = LinearFilter;
  field.needsUpdate = true;
  return field;
}

/** What the slab's shader reads. */
export function washUniforms() {
  return {
    uWashField: { value: washField() },
    uWashSpan: { value: new Vector2(1 / WASH.span[0], 1 / WASH.span[1]) },
    uWash: share,
    uWashFilm: film,
    uWashMirror: mirror,
    uWashView: mirrorView,
    uWashSun: { value: new Vector3(...SUN_OFFSET).normalize() },
  };
}

const n = (v: number) => v.toFixed(5);

export const WASH_PARS = /* glsl */ `
uniform sampler2D uWashField;
uniform vec2 uWashSpan;
uniform float uWash;
uniform float uWashFilm;
uniform sampler2D uWashMirror;
uniform mat4 uWashView;
uniform vec3 uWashSun;
float wDamp = 0.0;
float wFilm = 0.0;
vec2 wTilt = vec2(0.0);`;

/** After the stone's own color: how damp it is, where a film of water lies, and its darker color. */
export const washColor = (way: WashWay) => /* glsl */ `
  if (uWash < ${n(WASH.gone)}) {
    float wFlat = smoothstep(0.35, 0.9, sOut.y);
    // A side takes its water from the edge above it, in runs that thin downward.
    vec4 wField = texture2D(uWashField, (vGardenPos.xz + sOut.xz * 0.004) * uWashSpan + 0.5);
    float wRun = texture2D(uTile, vec2((vGardenPos.x - vGardenPos.z) * ${n(WASH.runRates[0])}, vGardenPos.y * ${n(WASH.runRates[1])}) + 0.17).g * 2.0 - 1.0;
    float wWhen = min(wField.r + (1.0 - wFlat) * (${n(WASH.runs)} * wRun + vGardenPos.y * ${n(WASH.runDown)}), ${n(WASH.gone)});
    // How far inside the damp this point lies, meters; the crystals fray its edge.
    float wRate = max(length(wField.ba), ${n(WASH.leastRate)});
    float wGrain = (sFirst - 1.0) + 0.6 * (sSecond - 1.0);
    float wIn = (wWhen - uWash) / wRate + ${n(WASH.fray)} * wGrain;
    wDamp = step(0.001, wWhen) * smoothstep(0.0, ${n(WASH.soft)} * (2.0 - wFlat), wIn);
    // The film of water lies inside the damp: shine dries before darkness.
    float wDeep = wIn - ${n(WASH.film)} - ${n(WASH.filmUneven)} * smoothstep(0.0, 0.8, wField.g);
    // It stops short of the slab's edge, where wet stone shows, and stands at the right end only.
    vec2 wToEdge = vec2(${n(SLAB.width / 2)}, ${n(SLAB.depth / 2)}) - abs(vGardenPos.xz) + 1e-5;
    wFilm = smoothstep(${n(WASH.lip[0])}, ${n(WASH.lip[1])}, wToEdge.x * wToEdge.y / max(wToEdge.x + wToEdge.y, 1e-4))
      * smoothstep(0.0, ${n(WASH.filmSoft)}, wDeep) * smoothstep(${n(WASH.filmFrom[0])}, ${n(WASH.filmFrom[1])}, vGardenPos.x) * uWashFilm;
    float wLum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    // Wet stone is darker and richer, and its crystals part more.
    float wDark = mix(1.0, mix(${n(WASH.sideDamp)}, mix(${n(WASH.damp)}, ${n(WASH.under)}, wFilm), wFlat), wDamp);
    diffuseColor.rgb = wLum * pow(diffuseColor.rgb / max(wLum, 1e-4), vec3(mix(1.0, ${n(WASH.rich)}, wDamp)))
      * mix(1.0, sTone, ${n(WASH.crystals)} * wDamp) * wDark;
    ${
      way === 'full'
        ? /* glsl */ `// The water's skin: level but for a slow swell. A rounded border tore the mirrored picture into
    // a ragged line along the film's edge.
    vec2 wSlow = vec2(texture2D(uTile, vGardenPos.xz * ${n(WASH.swellRate)} + 0.11).g, texture2D(uTile, vGardenPos.zx * ${n(WASH.swellRate)} + 0.63).g) * 2.0 - 1.0;
    wTilt = wSlow * ${n(WASH.swell)};`
        : ''
    }
  }`;

export const WASH_ROUGH = /* glsl */ `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, ${n(WASH.dampRough)}, wDamp);`;

/** The film mirrors the garden and the sky, more the lower one looks, and catches the sun. */
export const WASH_LIGHT = /* glsl */ `
  if (wDamp > 0.0) {
    vec3 wEye = normalize(cameraPosition - vGardenPos);
    vec3 wUp = normalize(sOut + vec3(wTilt.x, 0.0, wTilt.y));
    vec3 wBack = reflect(-wEye, wUp);
    float wAway2 = 1.0 - clamp(dot(wEye, sOut), 0.0, 1.0);
    float wF = ${n(WASH.shine[0])} + ${n(WASH.shine[1])} * pow(wAway2, ${n(WASH.shine[2])});
    vec4 wAt = uWashView * vec4(wBack.x, wBack.y * ${n(WASH.mirrorLow)}, wBack.z, 0.0);
    vec3 wSeen = pow(texture2D(uWashMirror, clamp(wAt.xy / max(wAt.w, 1e-3), 0.0, 1.0)).rgb, vec3(2.2)) * ${n(WASH.mirror)};
    wSeen = mix(vec3(dot(wSeen, vec3(0.2126, 0.7152, 0.0722))), wSeen, ${n(WASH.mirrorRich)});
    float wShow = wF * mix(${n(WASH.dampShine)} * wDamp, 1.0, wFilm);
    reflectedLight.directDiffuse *= 1.0 - wShow;
    reflectedLight.indirectDiffuse *= 1.0 - wShow;
    reflectedLight.indirectSpecular += wSeen * wShow;
    reflectedLight.directSpecular += directLight.color * wFilm * ${n(WASH.glint)} * pow(max(dot(wBack, uWashSun), 0.0), ${n(WASH.glintSharp)});
  }`;
