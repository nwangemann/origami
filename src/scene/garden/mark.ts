// The name in the sand (`MARK`): its uniforms, which the ground and the petals fallen on it read,
// and its coming and going. One word lies on the sand at a time, for the view that wants it
// (src/state/sandName.ts).
import { ClampToEdgeWrapping, LinearFilter, NoColorSpace, Texture, Vector2, Vector4 } from 'three';
import { MARK } from '../../design/pages.ts';
import { heldFor } from '../../state/visit.ts';
import { namePicture, nameWanted, type NameLay, type NameView } from '../../state/sandName.ts';

/** Where the word lies and how far it has come, for every shader that asks. */
export const markPlaceUniforms = {
  uMarkPlace: { value: new Vector4(0, 0, 1, 0) },
  uMarkSize: { value: new Vector2(1, 1) },
  uMarkEye: { value: new Vector2(1, 0) },
  uMarkShown: { value: 0 },
};

/** The GLSL that finds a place on the ground in the word's picture. */
export const MARK_PLACE = /* glsl */ `
uniform vec4 uMarkPlace;  // the word's middle (x, z), cosine and sine of its turn
uniform vec2 uMarkSize;   // one over the picture's width and length on the sand
uniform vec2 uMarkEye;    // how far off the eye's foot is, and how much the far end widens
uniform float uMarkShown; // how far the word has come, 0 to 1
/**
 * World (x, z) as a place in the picture, 0 in its middle and 0.5 at its edges. It is drawn longer,
 * and a little wider, the farther it lies from the eye, so that a low view sees all of it.
 */
vec2 markPlace(vec2 p) {
  vec2 q = p - uMarkPlace.xy;
  q = vec2(uMarkPlace.z * q.x - uMarkPlace.w * q.y, uMarkPlace.w * q.x + uMarkPlace.z * q.y);
  float away = max(1.0 - q.y / uMarkEye.x, 0.02);
  return vec2(q.x * pow(away, -uMarkEye.y), -uMarkEye.x * log(away)) * uMarkSize;
}
/** Whether a place lies in the picture: past its edge its scale has ended. */
bool markHolds(vec2 q) {
  return all(lessThan(abs(q), vec2(0.5)));
}
`;

/** What the ground's shader reads besides the place; the texture is this material's own. */
export function makeMarkUniforms() {
  return {
    ...markPlaceUniforms,
    uMark: { value: new Texture() },
    // The picture's whole scale, as if the word were its first size: whatever is measured from
    // the outline keeps its share of the word at every size.
    uMarkRaked: { value: new Vector2(2 * MARK.rangeEm * MARK.em, MARK.rings) },
    uMarkLook: { value: new Vector4(MARK.bevel, MARK.slope, MARK.tone, MARK.mistLift) },
    uMarkMist: { value: MARK.mistReach },
  };
}

/** The word as it lies now; a new visit has none yet. */
const laid = heldFor('visit', (): { view: NameView | null; shown: number } => ({
  view: null,
  shown: 0,
}));

function lay({ at, yawDeg, size, eye, widen }: NameLay): void {
  const { uMarkPlace, uMarkSize, uMarkEye } = markPlaceUniforms;
  const yaw = (yawDeg * Math.PI) / 180;
  uMarkPlace.value.set(at[0], at[1], Math.cos(yaw), Math.sin(yaw));
  uMarkSize.value.set(1 / size[0], 1 / size[1]);
  uMarkEye.value.set(eye, widen);
}

/** Sets a ground's rake for the view, and puts the picture into its own texture once it is in. */
function dress(
  { uMark, uMarkLook, uMarkRaked }: ReturnType<typeof makeMarkUniforms>,
  view: NameView,
): void {
  const { slope, tone, rings, mistLift } = view === 'rest' ? MARK.rest : MARK;
  uMarkLook.value.y = slope;
  uMarkLook.value.z = tone;
  uMarkLook.value.w = mistLift;
  uMarkRaked.value.set(2 * MARK.rangeEm * (view === 'rest' ? MARK.rest.rakedEm : MARK.em), rings);
  const image = namePicture();
  if (!image || uMark.value.image === image) return;
  const t = new Texture(image);
  t.colorSpace = NoColorSpace;
  t.wrapS = ClampToEdgeWrapping;
  t.wrapT = ClampToEdgeWrapping;
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  uMark.value.dispose();
  uMark.value = t;
}

/**
 * A frame of the word: laid where the landing's view wants it, and faded in there, or out where
 * it lies once no view wants it. The two views never see each other's place, so a change of view
 * lays it anew. True while there is more to show.
 */
export function tendMark(uniforms: ReturnType<typeof makeMarkUniforms>, dtMs: number): boolean {
  const want = nameWanted();
  if (want && want.view !== laid.view) {
    laid.view = null;
    laid.shown = 0;
  }
  const before = laid.shown;
  if (want) {
    laid.view = want.view;
    lay(want.lay);
    dress(uniforms, want.view);
  }
  const comes = want !== null && namePicture() !== null;
  if (comes) {
    const ms = want.view === 'rest' ? MARK.rest.arriveMs : MARK.fadeMs;
    laid.shown = want.atOnce ? 1 : Math.min(1, before + dtMs / ms);
  } else {
    laid.shown = Math.max(0, before - dtMs / MARK.leaveMs);
  }
  const s = laid.shown;
  markPlaceUniforms.uMarkShown.value = s * s * (3 - 2 * s);
  return comes ? s < 1 : s > 0;
}
