// The patterns printed on the paper's colored side, each found in the paper's shader as the
// distance from a place on the sheet to the nearest printed line. They are written in the sheet's
// own coordinates, so they bend and turn with the paper. How much of a pixel a line covers is
// worked out, not sampled, and a pattern too fine for the screen goes to its even tone. Beside a
// crease, the next fold line, an edge and a flap that lies over it, the print fades to bare paper.
import { OPENNESS_EDGE_RANGE } from '../../engine/constants.ts';
import { PATTERNS, type Pattern } from '../../state/pattern.ts';
import { PATTERN } from '../../design/pages.ts';

export { PATTERNS };

const f = (x: number): string => x.toFixed(5);

/** Per pattern: the distance to the nearest line's middle (or dot's), and the direction it is in. */
const SHAPES: Record<Pattern, string> = {
  // Rows of circles, each row in front of the one above it, with rings inside each circle.
  waves: /* glsl */ `
	vec3 best = vec3( 9.0, 1.0, 0.0 );
	float row = ceil( ( p.y - 1.0 ) * 2.0 );
	for ( int k = 0; k < 5; k ++ ) {
		float j = row + float( k );
		float odd = mod( j, 2.0 );
		vec2 to = p - vec2( 2.0 * floor( ( p.x - odd ) * 0.5 + 0.5 ) + odd, j * 0.5 );
		float r = max( length( to ), 1e-4 );
		float ring = r < 1.0 ? abs( fract( ( 1.0 - r ) / ${f(PATTERN.waveRing)} + 0.5 ) - 0.5 ) * ${f(PATTERN.waveRing)} : r - 1.0;
		if ( ring < best.x ) best = vec3( ring, to / r );
		if ( r < 1.0 ) break;
	}
	return best;`,
  // Round dots in rows that run from corner to corner of a square.
  dots: /* glsl */ `
	vec2 to = fract( vec2( p.x + p.y, p.y - p.x ) * 0.7071068 ) - 0.5;
	float r = max( length( to ), 1e-4 );
	return vec3( r, vec2( to.x - to.y, to.x + to.y ) * 0.7071068 / r );`,
};

const pick = PATTERNS.map((name, k) => {
  const { cells, half, mean } = PATTERN.shapes[name];
  const shape = `shape = vec3( ${f(cells)}, ${f(half)}, ${f(mean)} ); line = print_${name}( uv * shape.x );`;
  return `if ( uPrint.x == ${f(k + 1)} ) { ${shape} }`;
}).join('\n\telse ');

/** What the paper's shader needs to draw them. */
export const PATTERN_FUNCTIONS = /* glsl */ `
// The pattern's number (0 for none), its ink's gain and lift, and its strength.
uniform vec4 uPrint;
// How far beside a line the paper is bare, and from where the print is whole.
uniform vec2 uPrintBare;
${PATTERNS.map((name) => `vec3 print_${name}( vec2 p ) {${SHAPES[name]}\n}`).join('\n')}
/** How much of this pixel the pattern covers. */
float printCover( vec2 uv ) {
	vec3 line = vec3( 9.0, 1.0, 0.0 );
	vec3 shape = vec3( 1.0, 0.0, 0.0 );
	${pick}
	vec2 px = dFdx( uv ) * shape.x, py = dFdy( uv ) * shape.x;
	float reach = max( 0.5 * length( vec2( dot( line.yz, px ), dot( line.yz, py ) ) ), 1e-5 );
	float cover = clamp( ( min( line.x + reach, shape.y ) - max( line.x - reach, - shape.y ) ) / ( 2.0 * reach ), 0.0, 1.0 );
	return mix( cover, shape.z, smoothstep( ${f(PATTERN.blurFrom)}, ${f(PATTERN.blurTo)}, max( length( px ), length( py ) ) ) );
}
/** 1 at a line, 0 from where the print is whole. */
float printBeside( float d ) {
	return 1.0 - smoothstep( uPrintBare.x, uPrintBare.y, d );
}`;

/**
 * In the loop over a facet's sides: the raw edges, the creases folded so far and those of the next
 * step, whose fold line is drawn there. A crease's bare paper comes in as the step before starts.
 */
export const PATTERN_LINES = /* glsl */ `			bare = max( bare, max( edge, clamp( uCreaseNow + 1.0 - kind, 0.0, 1.0 ) ) * printBeside( d ) );`;

const FLAP = (from: string): string =>
  `printBeside( abs( ${from}.z * 2.0 - 1.0 ) * ${f(OPENNESS_EDGE_RANGE)} )`;

/** Prints the pattern over the colored side's own tone, under its creases and edges. */
export const PATTERN_TONE = /* glsl */ `if ( uPrint.w > 0.0 ) {
			float cover = printCover( vMapUv );
			// Beside the outline of a flap that lies over the paper, from the baked distance to it.
			float before = ${FLAP('vOpenFrom')};
			float after = ${FLAP('vOpenTo')};
			bare = max( bare, uOpenMix.w * max( min( before, after ), max( uOpenMix.y * before, uOpenMix.z * after ) ) );
			if ( gl_FrontFacing && vSeamInside <= 0.002 ) tone = mix( tone, tone * uPrint.y + uPrint.z, uPrint.w * ( 1.0 - bare ) * cover );
		}`;
