// The paper's three.js objects: the two-sided material, the mesh geometry and
// the line geometries, and the function that pushes a written pose to the GPU.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  LineBasicMaterial,
  MathUtils,
  MeshStandardMaterial,
  Sphere,
  SRGBColorSpace,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { OPENNESS_STRIDE } from '../../engine/motion/openness.ts';
import { HELPERS, PATTERN } from '../../design/pages.ts';
import { LIGHTS, SUN_OFFSET } from '../view.ts';
import { OPENNESS, PAPER, PAPER_TONE, WASHI } from './numbers.ts';
import { PATTERNS, PATTERN_FUNCTIONS, PATTERN_LINES, PATTERN_TONE } from './pattern.ts';
import { palette } from '../../design/tokens.ts';
import type { Vec2 } from '../../engine/types.ts';
import type { PaperMeshData } from '../../engine/mesh/buildMesh.ts';
import { LINE_SIDES, type PaperLines } from './paperLines.ts';
import { printInk, type Pattern } from '../../state/pattern.ts';
import { atEndOf } from '../../state/visit.ts';
import { washiBump, washiMap } from './washi.ts';

/**
 * A strip of a seam is drawn where this varying, 1 on its middle row, is above nothing. It is read
 * inside the part of the pixel the triangle covers (`centroid`): at the pixel's center, off the
 * triangle, a panel's edge could pass for a strip and a strip for a panel. `vSeam`, read at the
 * center, is for the derivatives.
 */
const ON_SEAM = 'vSeamInside > 0.002';

/**
 * The washi canvas holds the mottle in red and the mottle less the fibers in blue (`washi.ts`):
 * the mottle multiplies the paper's color, and the fibers are kept as a mask for the tone below.
 */
const MAP_CHUNK = /* glsl */ `
	float paperFiber = 0.0;
	#ifdef USE_MAP
	{
		vec4 washi = texture2D( map, vMapUv );
		paperFiber = clamp( ( 1.0 - washi.b / max( washi.r, 0.001 ) ) / uFiber.x, 0.0, 1.0 );
		diffuseColor.rgb *= washi.r;
	}
	#endif`;

/**
 * The dye and the grain's tone, over the tone below.
 *
 * Both lie on the colored side only, and a color near the accent's hue takes neither
 * (`PAPER_TONE.dyeHue`). The dye is paler in the sheet's middle and deeper toward its corners, so
 * each panel of a folded model shows another part of the sheet.
 *
 * The grain runs along the sheet's first axis, and the paper is a little deeper or paler by how
 * that direction lies to one fixed direction in the garden (`PAPER_TONE.grainAxis`): two panels
 * that face the same way but were folded from differently turned parts of the sheet differ, from
 * every side and on every screen, and a panel's tone changes only as the panel itself turns.
 * The direction is read from the sheet position's change across the pixel, so it needs no data and
 * follows the paper as it moves. A seam's strip has no width in the sheet: there the direction is
 * built from the crease's own and the strip's normal, which at each rim is the panel's, so a
 * folded edge takes the tone of the panel it bounds.
 */
const GRAIN_CHUNK = /* glsl */ `if ( gl_FrontFacing && uDyed > 0.0 ) {
		float fromMiddle = min( length( vMapUv - uSheetMiddle.xy ) * 1.41421 * uSheetMiddle.z, 1.0 );
		vec3 dye = mix( mix( uDyeMiddle, uDyeCorner, fromMiddle ), mix( vec3( 1.0 ), uDyeCornerPale, fromMiddle ), paperPale );
		diffuseColor.rgb *= mix( vec3( 1.0 ), dye, uDyed );
		vec3 p1 = dFdx( - vViewPosition ), p2 = dFdy( - vViewPosition );
		vec2 t1 = dFdx( vMapUv ), t2 = dFdy( vMapUv );
		vec3 axis = ( viewMatrix * vec4( uGrainAxis, 0.0 ) ).xyz;
		vec3 grain = vec3( 0.0 );
		vec3 sheet = vec3( 0.0 );
		if ( ${ON_SEAM} ) {
			// Along the crease the sheet position changes, across the strip it does not.
			vec2 along = dot( t1, t1 ) > dot( t2, t2 ) ? t1 : t2;
			float size = length( along );
			vec3 face = cross( p1, p2 );
			if ( size > 1e-9 && dot( face, face ) > 0.0 ) {
				along /= size;
				float k1 = dot( t1, along ), k2 = dot( t2, along );
				vec3 crease = cross( face, k2 * p1 - k1 * p2 );
				crease *= sign( dot( crease, k1 * p1 + k2 * p2 ) ) / max( length( crease ), 1e-20 );
				sheet = normalize( mix( vNormal / max( length( vNormal ), 1e-20 ), stripRim, stripThin ) );
				grain = along.x * crease - along.y * cross( sheet, crease );
			}
		} else {
			float det = t1.x * t2.y - t2.x * t1.y;
			if ( abs( det ) > 1e-14 ) {
				grain = ( p1 * t2.y - p2 * t1.y ) / det;
				grain /= max( length( grain ), 1e-20 );
				sheet = cross( p1, p2 );
				sheet /= max( length( sheet ), 1e-20 );
			}
		}
		float ga = dot( grain, axis ), na = dot( sheet, axis );
		// Along the axis 1, square to it in the sheet -1, less the lift; nothing on paper square to the axis.
		float lies = dot( grain, grain ) > 0.0 ? 2.0 * ga * ga - ( 1.0 + uGrainTone.z ) * ( 1.0 - na * na ) : 0.0;
		diffuseColor.rgb *= 1.0 - uDyed * mix( uGrainTone.x, uGrainTone.y, paperPale ) * lies;
	}`;

/** Finds the lines among one set of a facet's sides. */
const LINE_LOOP = /* glsl */ `for ( int k = 0; k < 4; k ++ ) {
			float d = vLineDist[ k ];
			float kind = vLineKind[ k ];
			float aa = max( fwidth( d ), 0.00001 );
			// A crease comes in as the step that first folds it starts.
			float on = clamp( uCreaseNow - kind, 0.0, 1.0 );
			crease = max( crease, on * ( 1.0 - smoothstep( uCrease.x - aa, uCrease.x + aa, d ) ) );
			float beside = 1.0 - smoothstep( 0.0, uCrease.z, d );
			band = max( band, on * beside * beside );
			float edge = step( 249.5, kind ) * step( kind, 250.5 );
			raw = max( raw, edge * ( 1.0 - smoothstep( uRawEdge.x - aa, uRawEdge.x + aa, d ) ) );
${PATTERN_LINES}
		}`;

/**
 * The paper's tone: the color of the side in view, its fibers, and the creases and raw edges that
 * cross it, all as shades of that color. A line is found from the distances the vertices carry to
 * their facet's sides (`paperLines.ts`); a seam's strip is the crease itself.
 */
const TONE_CHUNK = /* glsl */ `#include <color_fragment>
	findStrip( vNormal );
	{
		vec3 tone = gl_FrontFacing ? uPaperFront : uPaperBack;
		paperPale = smoothstep( uPale.x, uPale.y, dot( tone, vec3( 0.2126, 0.7152, 0.0722 ) ) );
		// Fibers: darker threads on pale paper, paler ones on dark.
		vec3 thread = mix( tone * uFiber.z + uFiber.w, tone * uFiber.y, paperPale );
		tone = mix( tone, thread, paperFiber * mix( uPale.z, 1.0, paperPale ) );
		float bare = 0.0;
		float crease = 0.0;
		float band = 0.0;
		float raw = 0.0;
		${LINE_LOOP}
		#ifdef PAPER_MORE_SIDES
		${LINE_LOOP.replaceAll('vLine', 'vMore')}
		#endif
		${PATTERN_TONE}
		if ( ${ON_SEAM} ) {
			crease = 1.0;
			band = 0.0;
			raw = 0.0;
		}
		// On dark paper a line is paler than the paper, as a crease or a cut edge of kami is.
		vec3 pale = tone * uLineTone.z + uLineTone.w;
		tone = mix( tone, mix( pale, tone * uLineTone.x, paperPale ), crease * uCrease.y );
		tone *= 1.0 - band * uCrease.w * paperPale;
		tone = mix( tone, mix( pale, tone * uLineTone.y, paperPale ), raw * uRawEdge.y );
		diffuseColor.rgb *= tone;
	}
	${GRAIN_CHUNK}`;

/**
 * Layers that touch (`PoseInfo.order`) have no depth order of their own: each vertex takes the
 * depth it would have a little nearer or farther along its own line of sight, by its place in
 * the stack, so the picture does not move and the nearest layer is drawn in front.
 */
const ORDER_CHUNK = /* glsl */ `#include <project_vertex>
	if (layerOrder != 0.0) {
		float towards = layerOrder * sign(dot(normalMatrix * normal, -mvPosition.xyz));
		vec4 near = mvPosition;
		near.xyz *= 1.0 - towards * uOrderStep / length(mvPosition.xyz);
		vec4 clip = projectionMatrix * near;
		gl_Position.z = clip.z / clip.w * gl_Position.w;
	}`;

/** A strip too thin to be seen as a side wall is lit as the panel it bounds (`findStrip`). */
const NORMAL_CHUNK = /* glsl */ `#include <normal_fragment_maps>
	normal = normalize( mix( normal, stripRim, stripThin ) );`;

/**
 * Looks the paper's shadow up a little toward the sun where light grazes it, and at the middle of
 * a seam's strip, which else lies in the shadow of its own stack (`LIGHTS`).
 */
const SHADOW_CHUNK = /* glsl */ `#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	{
		vec3 sheet = transformNormalByInverseViewMatrix( transformedNormal, viewMatrix );
		float facing = dot( sheet, uSunDirection );
		float graze = 1.0 - abs( facing );
		worldPosition.xyz += sheet * sign( facing ) * graze * graze * uShadowOffset;
		worldPosition.xyz += uSunDirection * uSeamShadowOffset * seam;
	}
	#endif
	#include <shadowmap_vertex>`;

const OPEN_VERTEX = /* glsl */ `
attribute vec4 openFrom;
attribute vec4 openTo;
attribute vec2 openHold;
attribute vec4 lineDist;
attribute vec4 lineKind;
#ifdef PAPER_MORE_SIDES
attribute vec4 moreDist;
attribute vec4 moreKind;
varying vec4 vMoreDist;
varying vec4 vMoreKind;
#endif
attribute float seam;
varying vec4 vOpenFrom;
varying vec4 vOpenTo;
varying vec2 vOpenHold;
varying vec4 vLineDist;
varying vec4 vLineKind;
varying float vSeam;
centroid varying float vSeamInside;`;

/**
 * The baked openness of the two resting states a step lies between (`openness.ts`): per side a
 * wide value, and the distance to a covering layer's outline, which is linear across a triangle,
 * so the outline is found here, in each pixel, as a straight line.
 */
const OPEN_FRAGMENT = /* glsl */ `
varying vec4 vOpenFrom;
varying vec4 vOpenTo;
varying vec2 vOpenHold;
varying vec4 vLineDist;
varying vec4 vLineKind;
#ifdef PAPER_MORE_SIDES
varying vec4 vMoreDist;
varying vec4 vMoreKind;
#endif
varying float vSeam;
centroid varying float vSeamInside;
// The next state's share of the wide value, the cover of the state before and of the next, and
// how far the shade has come in.
uniform vec4 uOpenMix;
// What a covered face keeps of the fill on dark paper and on pale, and of the sun; unused.
uniform vec4 uOpenFloor;
// The fill's power and the sun's.
uniform vec2 uOpenPower;
// How far under an outline the cover comes in: on the paper, and on a seam's strip.
uniform vec2 uOpenSoft;
// The openness under which no sun is left, and from which all of it is.
uniform vec2 uOpenSun;
// The shade beside a covering layer's outline: its width and its depth on dark paper, then on pale.
uniform vec4 uOpenContact;
uniform float uBackLight;
// The step and how far its own crease has come in.
uniform float uCreaseNow;
// Half-width, strength, the band's width and its strength.
uniform vec4 uCrease;
// Half-width and strength.
uniform vec2 uRawEdge;
// A crease's shade and a raw edge's on pale paper; a line's gain and lift on dark paper.
uniform vec4 uLineTone;
// The mask's full value, a fiber's shade on pale paper, its gain and lift on dark paper.
uniform vec4 uFiber;
// Where paper counts as pale (two luminances), and the fibers' strength on dark paper.
uniform vec3 uPale;
// The dye's tone in the sheet's middle and at its corners, and at the corners of pale paper.
uniform vec3 uDyeMiddle;
uniform vec3 uDyeCorner;
uniform vec3 uDyeCornerPale;
// The grain's fixed direction in the garden; its tone's strength on dark paper and on pale, and its lift.
uniform vec3 uGrainAxis;
uniform vec3 uGrainTone;
// How much of the dye and the grain's tone the colored side takes, 0 to 1.
uniform float uDyed;
// The middle of the sheet, and how much nearer a square's corners lie to theirs, a factor.
uniform vec3 uSheetMiddle;
// The light the garden throws back at pale paper, and the direction it comes from.
uniform vec3 uBounce;
uniform vec3 uBounceFrom;
// Paper held off the stone: the openness no face falls under, how far it is held (0 to 1), and
// the garden's light on a face turned from the sun, as a share of the bounce.
uniform vec3 uHeld;
// How pale the side in view is, 0 to 1; set with the tone.
float paperPale = 1.0;
// Half a strip's width, in pixels, up to which it is lit as the panel beside it, and from which not.
uniform vec2 uStripThin;
// How far this fragment is lit as the panel beside its strip, 0 to 1, and that panel's normal.
float stripThin = 0.0;
vec3 stripRim = vec3( 0.0, 1.0, 0.0 );
// Along a strip vSeam runs from 0 at a rim to 1 in the middle, and the normal n turns with it from
// the panel's: followed back to 0 it is the panel's again. Where that panel is turned away from the
// eye, the strip is seen beside the other one, whose normal is the first's mirrored in the middle's.
void findStrip( vec3 n ) {
	vec2 across = vec2( dFdx( vSeam ), dFdy( vSeam ) );
	float steep = max( dot( across, across ), 1e-12 );
	vec3 turn = ( dFdx( n ) * across.x + dFdy( n ) * across.y ) / steep;
	vec3 rim = n - vSeam * turn;
	vec3 middle = n + ( 1.0 - vSeam ) * turn;
	// Before the way out: past one that only some pixels take, a derivative is undefined.
	vec3 px = dFdx( vViewPosition ), py = dFdy( vViewPosition );
	if ( ! ( ${ON_SEAM} ) || dot( rim, rim ) < 1e-6 ) return;
	stripRim = normalize( rim ) * ( gl_FrontFacing ? 1.0 : - 1.0 );
	if ( dot( stripRim, vViewPosition ) < 0.0 ) stripRim = - reflect( stripRim, middle / max( length( middle ), 1e-6 ) );
	stripRim *= dot( stripRim, vViewPosition ) < 0.0 ? - 1.0 : 1.0;
	// The strip's half-width as if it faced the eye, over the width of a pixel at its distance: a
	// strip only seen edge-on lies beside its wide other half and keeps that half's look.
	vec3 run = normalize( px * across.y - py * across.x );
	vec3 wide = ( px * across.x + py * across.y ) / steep;
	wide -= run * dot( wide, run );
	float pixel = sqrt( abs( dot( cross( px, py ), normalize( vViewPosition ) ) ) );
	stripThin = 1.0 - smoothstep( uStripThin.x, uStripThin.y, length( wide ) / max( pixel, 1e-9 ) );
}
// Under a covering layer (x), and beside its outline on the open side (y).
vec2 paperCover( float edge ) {
	float d = edge * 2.0 - 1.0;
	// The cover comes in under the outline, not at it: light reaches a little way under an edge,
	// and the paper in view beside a layer is never the dark of the paper beneath it.
	// A seam's strip runs from one layer's rim to another's, often from open paper to covered: on
	// it the cover comes in over a long way, so the side of a stack shades off into its folds.
	float under = clamp( - d / max( fwidth( d ), ${ON_SEAM} ? uOpenSoft.y : uOpenSoft.x ), 0.0, 1.0 );
	float beside = 1.0 - smoothstep( 0.0, mix( uOpenContact.x, uOpenContact.z, paperPale ), d );
	return vec2( under, beside * beside );
}
float paperOpenness( bool front ) {
	vec2 a = front ? vOpenFrom.xz : vOpenFrom.yw;
	vec2 b = front ? vOpenTo.xz : vOpenTo.yw;
	vec2 before = paperCover( a.y );
	vec2 after = paperCover( b.y );
	// What the bake found covered all through the step stays covered.
	float hold = front ? vOpenHold.x : vOpenHold.y;
	vec2 cover = max( hold * before * after, max( uOpenMix.y * before, uOpenMix.z * after ) );
	float open = mix( a.x, b.x, uOpenMix.x ) * ( 1.0 - cover.x ) * ( 1.0 - mix( uOpenContact.y, uOpenContact.w, paperPale ) * cover.y );
	// Where a triangle's edge crosses a pixel the values are read beyond the triangle: kept in
	// range, or a power of a negative openness leaves a black dot there.
	// Held off the stone, the stone covers nothing: no face keeps less than uHeld.x.
	return mix( 1.0, clamp( max( open, uHeld.x ), 0.0, 1.0 ), uOpenMix.w );
}`;

/**
 * After the lights: openness takes from the fill and the sun, and a face turned from the sun
 * takes a little of it through the sheet where its far side is open and in the light.
 */
const OPEN_LIGHT_CHUNK = /* glsl */ `#include <lights_fragment_end>
	{
		float open = paperOpenness( gl_FrontFacing );
		float far = paperOpenness( ! gl_FrontFacing );
		// Wide: full on a face turned to it, a quarter on one square to it, none on one turned away.
		float bounced = 0.5 + 0.5 * dot( geometryNormal, ( viewMatrix * vec4( uBounceFrom, 0.0 ) ).xyz );
		reflectedLight.indirectDiffuse += uBounce * max( paperPale, uHeld.y ) * bounced * bounced * diffuseColor.rgb * RECIPROCAL_PI;
		float fillFloor = mix( uOpenFloor.x, uOpenFloor.y, paperPale );
		reflectedLight.indirectDiffuse *= fillFloor + ( 1.0 - fillFloor ) * pow( open, uOpenPower.x );
		reflectedLight.directDiffuse *= uOpenFloor.z + ( 1.0 - uOpenFloor.z ) * pow( open, uOpenPower.y ) * smoothstep( uOpenSun.x, uOpenSun.y, open );
		#if NUM_DIR_LIGHTS > 0
		float through = saturate( dot( - geometryNormal, directionalLights[ 0 ].direction ) );
		// Held in the air, a face turned from the sun takes the garden's light from all round.
		float shaded = 1.0 - smoothstep( 0.0, 0.5, dot( geometryNormal, directionalLights[ 0 ].direction ) );
		reflectedLight.indirectDiffuse += uBounce * uHeld.z * shaded * diffuseColor.rgb * RECIPROCAL_PI;
		if ( through > 0.0 && ! ( ${ON_SEAM} ) ) {
			float lit = far;
			#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
			DirectionalLightShadow sunShadow = directionalLightShadows[ 0 ];
			lit *= receiveShadow ? getShadow( directionalShadowMap[ 0 ], sunShadow.shadowMapSize, sunShadow.shadowIntensity, sunShadow.shadowBias, sunShadow.shadowRadius, vDirectionalShadowCoord[ 0 ] ) : 1.0;
			#endif
			// What comes through has the color of the side in view, dimmed by the far side's.
			vec3 sheet = ( gl_FrontFacing ? uPaperFront : uPaperBack ) * sqrt( gl_FrontFacing ? uPaperBack : uPaperFront );
			reflectedLight.directDiffuse += uBackLight * through * lit * directionalLights[ 0 ].color * sheet * RECIPROCAL_PI;
		}
		#endif
	}`;

/** The garden's light on pale paper: from the side away from the sun, below the horizon. */
/**
 * Paper lifted off the stone (the chooser's held model): the stone no longer covers its underside,
 * and the garden's light reaches dark paper too. One value for every paper; all 0 on the stone.
 */
const HELD = new Vector3(0, 0, 0);

/**
 * How far the paper is held off the stone, 0 to 1, the openness its faces then keep, and the
 * light a face turned from the sun then takes, as a share of the bounce.
 */
export function setPaperHeld(amount: number, open: number, fill: number): void {
  HELD.set(open * amount, amount, fill * amount);
}
atEndOf('view', () => setPaperHeld(0, 0, 0));

const BOUNCE = {
  uHeld: { value: HELD },
  uBounce: { value: new Color(LIGHTS.bounce.color).multiplyScalar(LIGHTS.bounce.strength) },
  uBounceFrom: {
    value: new Vector3(-SUN_OFFSET[0], 0, -SUN_OFFSET[2])
      .normalize()
      .setY(-LIGHTS.bounce.below)
      .normalize(),
  },
};

/** The dye, the grain's tone and the contact shade: the same numbers for every paper. */
const SHEET_TONE = {
  uDyeMiddle: { value: new Vector3(...PAPER_TONE.dyeMiddle) },
  uDyeCorner: { value: new Vector3(...PAPER_TONE.dyeCorner) },
  uDyeCornerPale: { value: new Vector3(...PAPER_TONE.dyeCornerPale) },
  uGrainAxis: { value: new Vector3(...PAPER_TONE.grainAxis).normalize() },
  uGrainTone: {
    value: new Vector3(PAPER_TONE.grainTone, PAPER_TONE.grainTonePale, PAPER_TONE.grainLift),
  },
  uOpenContact: {
    value: new Vector4(
      OPENNESS.contactWidth,
      OPENNESS.contactShade,
      OPENNESS.contactWidthPale,
      OPENNESS.contactShadePale,
    ),
  },
};

const ACCENT_HUE = hueOf(palette.shu);

function hueOf(hex: string): number {
  return new Color(hex).getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace).h * 360;
}

/** How much of the dye and the grain's tone a paper takes: none near the accent's hue. */
function dyedShare(hex: string): number {
  const apart = Math.abs(hueOf(hex) - ACCENT_HUE);
  const [none, all] = PAPER_TONE.dyeHue;
  return MathUtils.smoothstep(Math.min(apart, 360 - apart), none, all);
}

/** A paper color as the material holds it: lifted toward white by `PAPER.toeLift`, linear. */
function paperColor(hex: string, into = new Color()): Color {
  into.set(hex);
  return into.lerp(WHITE, PAPER.toeLift);
}

const WHITE = new Color(1, 1, 1);

/** A pattern's ink on a paper: its gain and lift (`PATTERN.ink`). */
function patternInk(front: string): readonly [number, number] {
  const { r, g, b } = paperColor(front);
  const dark = 0.2126 * r + 0.7152 * g + 0.0722 * b < PATTERN.darkUnder;
  return dark ? PATTERN.ink.deep : PATTERN.ink.pale;
}

/**
 * `MeshStandardMaterial` whose color is the model's front where the viewer sees a triangle's
 * front face, and its back elsewhere (the mesh winds every facet counter-clockwise in paper
 * space, so the colored side of kami is the front face). The washi texture multiplies both, and
 * the shader draws the fibers, the creases and the raw edges as shades of that color. `sets` is
 * how many sets of sides the mesh carries (`lineSets`).
 */
export function makePaperMaterial(
  front: string,
  back: string,
  sets: number,
  sheet: readonly Vec2[],
): MeshStandardMaterial {
  const [w, h] = [0, 1].map((k) => Math.max(...sheet.map((p) => p[k]!))) as [number, number];
  const mat = new MeshStandardMaterial({
    color: '#ffffff',
    roughness: PAPER.roughness,
    metalness: PAPER.metalness,
    side: DoubleSide,
    map: washiMap(),
    bumpMap: washiBump(),
    bumpScale: WASHI.bumpScale,
  });
  const uniforms = {
    uPaperFront: { value: paperColor(front) },
    uPaperBack: { value: paperColor(back) },
    uDyed: { value: dyedShare(front) },
    uSheetMiddle: { value: new Vector3(w / 2, h / 2, Math.SQRT2 / Math.hypot(w, h)) },
    uOrderStep: { value: PAPER.orderStepMeters },
    uSunDirection: { value: new Vector3(...SUN_OFFSET).normalize() },
    uShadowOffset: { value: LIGHTS.paperShadowOffset },
    uSeamShadowOffset: { value: LIGHTS.seamShadowOffset },
    uStripThin: { value: new Vector2(...PAPER_TONE.stripThin) },
    uOpenMix: { value: new Vector4(0, 1, 0, 0) },
    uOpenFloor: {
      value: new Vector4(OPENNESS.floor, OPENNESS.floorPale, OPENNESS.sunFloor, 0),
    },
    uOpenPower: { value: new Vector2(OPENNESS.fillPower, OPENNESS.sunPower) },
    uOpenSoft: { value: new Vector2(OPENNESS.edgeSoft, OPENNESS.seamSoft) },
    uOpenSun: { value: new Vector2(OPENNESS.sunFrom, OPENNESS.sunTo) },
    uBackLight: { value: OPENNESS.backLight },
    uCreaseNow: { value: 0 },
    uCrease: {
      value: new Vector4(
        PAPER_TONE.creaseHalfWidth,
        PAPER_TONE.creaseStrength,
        PAPER_TONE.creaseBand,
        PAPER_TONE.creaseBandShade,
      ),
    },
    uRawEdge: { value: new Vector2(PAPER_TONE.edgeHalfWidth, PAPER_TONE.edgeStrength) },
    uLineTone: {
      value: new Vector4(
        PAPER_TONE.creaseShade,
        PAPER_TONE.edgeShade,
        PAPER_TONE.darkLineGain,
        PAPER_TONE.darkLineLift,
      ),
    },
    uFiber: {
      value: new Vector4(
        1 - Math.pow(PAPER_TONE.fiberInk, 2.2),
        PAPER_TONE.fiberShade,
        PAPER_TONE.darkFiberGain,
        PAPER_TONE.darkFiberLift,
      ),
    },
    uPale: {
      value: new Vector3(PAPER_TONE.paleFrom, PAPER_TONE.paleTo, PAPER_TONE.darkFiberStrength),
    },
    uPrint: { value: new Vector4(0, ...patternInk(front), 0) },
    uPrintBare: { value: new Vector2(...PATTERN.bare) },
    ...SHEET_TONE,
    ...BOUNCE,
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nattribute float layerOrder;\nuniform float uOrderStep;\nuniform vec3 uSunDirection;\nuniform float uShadowOffset;\nuniform float uSeamShadowOffset;${OPEN_VERTEX}`,
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n\tvOpenFrom = openFrom;\n\tvOpenTo = openTo;\n\tvOpenHold = openHold;\n\tvLineDist = lineDist;\n\tvLineKind = lineKind;\n\tvSeam = seam;\n\tvSeamInside = seam;\n\t#ifdef PAPER_MORE_SIDES\n\tvMoreDist = moreDist;\n\tvMoreKind = moreKind;\n\t#endif',
      )
      .replace('#include <project_vertex>', ORDER_CHUNK)
      .replace('#include <shadowmap_vertex>', SHADOW_CHUNK);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform vec3 uPaperFront;\nuniform vec3 uPaperBack;${OPEN_FRAGMENT}${PATTERN_FUNCTIONS}`,
      )
      .replace('#include <map_fragment>', MAP_CHUNK)
      .replace('#include <color_fragment>', TONE_CHUNK)
      .replace('#include <normal_fragment_maps>', NORMAL_CHUNK)
      .replace('#include <lights_fragment_end>', OPEN_LIGHT_CHUNK);
  };
  if (sets > 1) mat.defines = { ...mat.defines, PAPER_MORE_SIDES: '' };
  mat.customProgramCacheKey = () => 'origami-paper';
  mat.userData['paperColors'] = { uniforms, front, back };
  mat.userData['openMix'] = uniforms.uOpenMix.value;
  mat.userData['creaseNow'] = uniforms.uCreaseNow;
  mat.userData['print'] = uniforms;
  return mat;
}

/** 0 to 1 with no slope at either end, held outside. */
function ease(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

/**
 * Where the paper is between two resting states' openness: `progress` through the step (0 to 1),
 * and `amount`, how far the shade has come in since the baked values arrived (0 none, 1 all).
 */
export function setOpennessMix(mat: MeshStandardMaterial, progress: number, amount: number): void {
  const mix = mat.userData['openMix'] as Vector4 | undefined;
  if (!mix) return;
  const f = Math.min(1, Math.max(0, progress));
  mix.set(ease(f), 1 - ease(f / OPENNESS.settle), ease((f - 1) / OPENNESS.settle + 1), amount);
}

/**
 * Which creases show: those folded by a step before `step` (0-based), and the playing step's own,
 * which comes in over the first `PAPER_TONE.creaseArrive` of the step.
 */
export function setCreaseStep(mat: MeshStandardMaterial, step: number, progress: number): void {
  const now = mat.userData['creaseNow'] as { value: number } | undefined;
  if (now) now.value = step + ease(progress / PAPER_TONE.creaseArrive);
}

/**
 * The pattern on a model's paper: `amount` is how far it has come up (0 to 1), and `folded` how
 * far the last step has gone, over whose end the print grows to its finished strength.
 */
export function setPrint(
  mat: MeshStandardMaterial,
  id: string,
  pattern: Pattern | null,
  amount: number,
  folded: number,
): void {
  const { uPrint, uPrintBare } = mat.userData['print'] as {
    uPrint: { value: Vector4 };
    uPrintBare: { value: Vector2 };
  };
  const ink = pattern && printInk(id, pattern);
  if (!ink) {
    uPrint.value.setX(0).setW(0);
    return;
  }
  const done = ease((folded - PATTERN.doneFrom) / (1 - PATTERN.doneFrom));
  uPrint.value.setX(PATTERNS.indexOf(pattern) + 1).setW(amount * MathUtils.lerp(...ink, done));
  uPrintBare.value.set(
    MathUtils.lerp(PATTERN.bare[0], PATTERN.bareDone[0], done),
    MathUtils.lerp(PATTERN.bare[1], PATTERN.bareDone[1], done),
  );
}

/**
 * Writes the openness of the resting states `from` and `to` into the surface's two attributes:
 * the facets' own vertices as baked, the seams' middle rows from the rims they lie between, so a
 * strip is shaded as the paper it joins (its inside is the inside of the fold). `hold` is the
 * step's holds (`BakedOpenness.holds`).
 */
export function uploadOpenness(
  g: PaperGeometries,
  mesh: PaperMeshData,
  from: Uint8Array,
  to: Uint8Array,
  hold: Uint8Array | null,
): void {
  const S = OPENNESS_STRIDE;
  // Which covers last through the step (none when there is no step: the last state at rest).
  const held = g.surface.getAttribute('openHold') as BufferAttribute;
  const h = held.array as Uint8Array;
  const own = mesh.ownVertices;
  for (let v = 0; v < own; v++) {
    const bits = hold ? hold[v >> 2]! >> ((v & 3) * 2) : 0;
    h[v * 2] = bits & 1 ? 255 : 0;
    h[v * 2 + 1] = bits & 2 ? 255 : 0;
  }
  for (let k = 0; k < mesh.midRefs.length / 4; k++) {
    for (let c = 0; c < 2; c++) {
      let sum = 0;
      for (let r = 0; r < 4; r++) sum += h[mesh.midRefs[k * 4 + r]! * 2 + c]!;
      h[(own + k) * 2 + c] = sum / 4;
    }
  }
  held.needsUpdate = true;
  [from, to].forEach((state, n) => {
    const attribute = g.surface.getAttribute(n === 0 ? 'openFrom' : 'openTo') as BufferAttribute;
    const out = attribute.array as Uint8Array;
    out.set(state);
    const refs = mesh.midRefs;
    for (let k = 0; k < refs.length / 4; k++) {
      const la = refs[k * 4]! * S;
      const lb = refs[k * 4 + 1]! * S;
      const ra = refs[k * 4 + 2]! * S;
      const rb = refs[k * 4 + 3]! * S;
      const wl = mesh.midWeights[k * 3]!;
      const wr = mesh.midWeights[k * 3 + 1]!;
      const o = (mesh.ownVertices + k) * S;
      for (let c = 0; c < S; c++) {
        const left = state[la + c]! + wl * (state[lb + c]! - state[la + c]!);
        const right = state[ra + c]! + wr * (state[rb + c]! - state[ra + c]!);
        out[o + c] = Math.round((left + right) / 2);
      }
    }
    attribute.needsUpdate = true;
  });
}

interface PaperColors {
  uniforms: {
    uPaperFront: { value: Color };
    uPaperBack: { value: Color };
    uDyed: { value: number };
  };
  front: string;
  back: string;
}

/** Lab: shows the paper in `tone` on both sides (true = the model's own colors). */
export function tintPaper(mat: MeshStandardMaterial, tone: string | null): void {
  const c = mat.userData['paperColors'] as PaperColors | undefined;
  if (!c) return;
  paperColor(tone ?? c.front, c.uniforms.uPaperFront.value);
  paperColor(tone ?? c.back, c.uniforms.uPaperBack.value);
  c.uniforms.uDyed.value = dyedShare(tone ?? c.front);
}

const mixed = new Color();

/**
 * Shows the paper part way from one pair of colors to another: `mix` 0 is `from`, 1 is `to`. The
 * colors cross in the linear light the material holds them in.
 */
export function setPaperColors(
  mat: MeshStandardMaterial,
  from: Readonly<{ front: string; back: string }>,
  to: Readonly<{ front: string; back: string }>,
  mix: number,
): void {
  const c = mat.userData['paperColors'] as PaperColors | undefined;
  if (!c) return;
  paperColor(from.front, c.uniforms.uPaperFront.value).lerp(paperColor(to.front, mixed), mix);
  paperColor(from.back, c.uniforms.uPaperBack.value).lerp(paperColor(to.back, mixed), mix);
  c.uniforms.uDyed.value = MathUtils.lerp(dyedShare(from.front), dyedShare(to.front), mix);
  // A print is a shade of the paper it lies on: deep on a dark paper, pale on a light one.
  const { uPrint } = mat.userData['print'] as { uPrint: { value: Vector4 } };
  const [gainFrom, liftFrom] = patternInk(from.front);
  const [gainTo, liftTo] = patternInk(to.front);
  uPrint.value.setY(MathUtils.lerp(gainFrom, gainTo, mix));
  uPrint.value.setZ(MathUtils.lerp(liftFrom, liftTo, mix));
}

/** Lab: draws the vertex colors (or stops). */
export function setVertexColors(mat: MeshStandardMaterial | LineBasicMaterial, on: boolean): void {
  if (mat.vertexColors === on) return;
  mat.vertexColors = on;
  mat.needsUpdate = true;
}

/** Lab: wireframe on or off. */
export function setWireframe(mat: MeshStandardMaterial, on: boolean): void {
  mat.wireframe = on;
}

export const makeLineMaterial = (opacity: number): LineBasicMaterial =>
  new LineBasicMaterial({
    color: PAPER.creaseColor,
    transparent: true,
    opacity,
    depthWrite: false,
  });

export interface PaperGeometries {
  surface: BufferGeometry;
  creases: BufferGeometry;
  edges: BufferGeometry;
}

/** The attributes that hold each set of a facet's sides: their distances and their kinds. */
const LINE_ATTRIBUTES = [
  ['lineDist', 'lineKind'],
  ['moreDist', 'moreKind'],
] as const;

/** Geometries that share the mesh data's arrays: writing a pose writes straight into them. */
export function makePaperGeometries(mesh: PaperMeshData, lines: PaperLines): PaperGeometries {
  const surface = new BufferGeometry();
  surface.setAttribute('position', new BufferAttribute(mesh.positions, 3));
  surface.setAttribute('normal', new BufferAttribute(mesh.normals, 3));
  surface.setAttribute('uv', new BufferAttribute(mesh.uvs, 2));
  surface.setAttribute('layerOrder', new BufferAttribute(mesh.order, 1));
  // Open everywhere until the baked values are written in (`uploadOpenness`).
  for (const name of ['openFrom', 'openTo']) {
    const bytes = new Uint8Array((mesh.positions.length / 3) * OPENNESS_STRIDE).fill(255);
    surface.setAttribute(name, new BufferAttribute(bytes, OPENNESS_STRIDE, true));
  }
  surface.setAttribute(
    'openHold',
    new BufferAttribute(new Uint8Array((mesh.positions.length / 3) * 2), 2, true),
  );
  // The facets' sides, for the creases and raw edges the shader draws; written once.
  lines.sets.forEach(({ distance, kind }, n) => {
    surface.setAttribute(LINE_ATTRIBUTES[n]![0], new BufferAttribute(distance, LINE_SIDES));
    surface.setAttribute(LINE_ATTRIBUTES[n]![1], new BufferAttribute(kind, LINE_SIDES));
  });
  surface.setAttribute('seam', new BufferAttribute(lines.seam, 1, true));
  // The facets' own triangles, then the strips that close the seams between them.
  const index = new Uint32Array(mesh.index.length + mesh.seamIndex.length);
  index.set(mesh.index);
  index.set(mesh.seamIndex, mesh.index.length);
  surface.setIndex(new BufferAttribute(index, 1));
  const creases = new BufferGeometry();
  creases.setAttribute('position', new BufferAttribute(mesh.creasePositions, 3));
  const edges = new BufferGeometry();
  edges.setAttribute('position', new BufferAttribute(mesh.edgePositions, 3));
  // One sphere for the whole motion, so no frame scans the vertices for bounds: the paper stays
  // within PAPER.boundsReach sheet widths of the middle of the slab's top, however it folds.
  const radius = PAPER.boundsReach * mesh.sheetMeters;
  for (const g of [surface, creases, edges]) {
    g.boundingSphere = new Sphere(new Vector3(0, radius / 2, 0), radius);
  }
  return { surface, creases, edges };
}

/**
 * After a pose and its normals are written: mark the arrays for upload and show `creaseCount`
 * crease segments. The layer order goes up only when it `reordered`. The bounds are fixed (see
 * `makePaperGeometries`).
 */
export function uploadPose(g: PaperGeometries, creaseCount: number, reordered: boolean): void {
  if (reordered) g.surface.getAttribute('layerOrder').needsUpdate = true;
  g.surface.getAttribute('position').needsUpdate = true;
  g.surface.getAttribute('normal').needsUpdate = true;
  g.creases.getAttribute('position').needsUpdate = true;
  g.creases.setDrawRange(0, creaseCount * 2);
  g.edges.getAttribute('position').needsUpdate = true;
}

/** X-ray: the moving facets and the rest as two meshes over the paper's own arrays. */
export interface XrayGeometries {
  moving: BufferGeometry;
  rest: BufferGeometry;
}

/**
 * Two geometries sharing the surface's attributes (uploaded once), each with an index as long as
 * the paper's, written per step and cut by its draw range.
 */
export function makeXrayGeometries(g: PaperGeometries): XrayGeometries {
  const length = g.surface.getIndex()?.count ?? 0;
  const share = (): BufferGeometry => {
    const out = new BufferGeometry();
    for (const name of [
      'position',
      'normal',
      'uv',
      'layerOrder',
      'openFrom',
      'openTo',
      'openHold',
      ...LINE_ATTRIBUTES.flat(),
      'seam',
    ]) {
      if (g.surface.hasAttribute(name)) out.setAttribute(name, g.surface.getAttribute(name));
    }
    out.setIndex(new BufferAttribute(new Uint32Array(length), 1));
    out.setDrawRange(0, 0);
    out.boundingSphere = g.surface.boundingSphere;
    return out;
  };
  return { moving: share(), rest: share() };
}

/** Splits the paper's triangles between the x-ray's two meshes by facet. */
export function setXraySubset(
  x: XrayGeometries,
  mesh: PaperMeshData,
  moving: ReadonlySet<number>,
): void {
  const a = x.moving.getIndex()!;
  const b = x.rest.getIndex()!;
  const ia = a.array as Uint32Array;
  const ib = b.array as Uint32Array;
  let na = 0;
  let nb = 0;
  mesh.facets.forEach((id, slot) => {
    const s0 = mesh.indexStart[slot]!;
    const part = mesh.index.subarray(s0, s0 + mesh.indexCount[slot]!);
    if (moving.has(id)) {
      ia.set(part, na);
      na += part.length;
    } else {
      ib.set(part, nb);
      nb += part.length;
    }
  });
  // A seam goes with the solid part when either facet it joins does, so no slit opens beside it.
  const slotMoves = mesh.facets.map((id) => moving.has(id));
  for (let t = 0; t < mesh.seamSlots.length / 2; t++) {
    const part = mesh.seamIndex.subarray(t * 3, t * 3 + 3);
    if (slotMoves[mesh.seamSlots[t * 2]!] || slotMoves[mesh.seamSlots[t * 2 + 1]!]) {
      ia.set(part, na);
      na += 3;
    } else {
      ib.set(part, nb);
      nb += 3;
    }
  }
  a.needsUpdate = true;
  b.needsUpdate = true;
  x.moving.setDrawRange(0, na);
  x.rest.setDrawRange(0, nb);
}

/** The paper's material for the x-ray's other layers: translucent, writing no depth. */
export function makeXrayMaterial(
  front: string,
  back: string,
  sets: number,
  sheet: readonly Vec2[],
): MeshStandardMaterial {
  const mat = makePaperMaterial(front, back, sets, sheet);
  mat.transparent = true;
  mat.opacity = HELPERS.xrayOpacity;
  mat.depthWrite = false;
  return mat;
}

export function disposeXray(x: XrayGeometries): void {
  // The attributes belong to the paper's surface; only the index buffers are the x-ray's own.
  x.moving.dispose();
  x.rest.dispose();
}

export function disposePaper(g: PaperGeometries): void {
  g.surface.dispose();
  g.creases.dispose();
  g.edges.dispose();
}
