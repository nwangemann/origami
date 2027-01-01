// The site's mark as a drawing: a square sheet, every crease of the crane, and the folded crane
// over them. The shape is the engine's, written by `npm run mark` (src/design/mark.json); this
// draws it at a size, for a page, a saved picture or a file.
import { SITE_MARK } from './pages.ts';
import { indigo, palette, type IndigoTone } from './tokens.ts';

/** The mark's shape. Lengths are in units of its box, which is `box` wide and high. */
export interface MarkShape {
  box: number;
  /** Where the sheet lies, and its side. */
  sheet: { at: number; side: number };
  /** The sheet's edge and a crease, as wide as they are drawn on a large mark. */
  edge: number;
  crease: number;
  /** Every crease of the sheet, as one path. */
  creases: string;
  /** The crane's panels, from the lowest to the topmost. */
  panels: { tone: IndigoTone; points: string }[];
}

const n = (value: number): string => String(Number(value.toFixed(2)));

/**
 * How wide the mark's lines are on a mark `px` a side, in units of its box: as drawn, and never
 * under the held weights, so that a small mark keeps its creases. Without a size, as drawn.
 */
export function markWeights(shape: MarkShape, px?: number): { crease: number; edge: number } {
  if (!px) return { crease: shape.crease, edge: shape.edge };
  const unit = shape.box / px;
  return {
    crease: Math.max(shape.crease, SITE_MARK.creaseHeldPx * unit),
    edge: Math.max(shape.edge, SITE_MARK.edgeHeldPx * unit),
  };
}

/** The mark's parts, for the inside of an `svg` whose view box is the mark's box. */
export function markParts(shape: MarkShape, px?: number): string {
  const { at, side } = shape.sheet;
  const { crease, edge } = markWeights(shape, px);
  return (
    `<rect x="${at}" y="${at}" width="${side}" height="${side}" fill="${palette.washi}" ` +
    `stroke="${palette.stone}" stroke-width="${n(edge)}"/>` +
    `<path d="${shape.creases}" fill="none" stroke="${palette.stone}" ` +
    `stroke-width="${n(crease)}" stroke-linecap="round"/>` +
    shape.panels.map((p) => `<polygon points="${p.points}" fill="${indigo[p.tone]}"/>`).join('')
  );
}

/** The whole mark as an SVG picture: `px` a side with its lines held for that size, or unsized. */
export function markSvg(shape: MarkShape, px?: number): string {
  const size = px ? ` width="${px}" height="${px}"` : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg"${size} viewBox="0 0 ${shape.box} ${shape.box}">` +
    `${markParts(shape, px)}</svg>`
  );
}
