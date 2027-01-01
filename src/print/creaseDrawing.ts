// The unfolded sheet with every crease, as an SVG string in millimeters: valleys and mountains as
// the printed page draws them. Pure: no three, no DOM.
import type { Model, Vec2 } from '../engine/types.ts';
import { creasePattern } from './foldFile.ts';
import { paleOf } from './flatDrawing.ts';
import { PRINT } from './numbers.ts';
import { joined } from './sheetPattern.ts';

const r = (x: number): string => x.toFixed(3);

export function drawCreases(model: Model, label: string): string {
  const { vertices, edges, assignment } = creasePattern(model);
  const { side, inset } = PRINT.pattern;
  const xs = vertices.map((v) => v[0]);
  const ys = vertices.map((v) => v[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = side / Math.max(x1 - x0, y1 - y0);
  const width = (x1 - x0) * scale + 2 * inset;
  const height = (y1 - y0) * scale + 2 * inset;
  const P = ([x, y]: Vec2): string =>
    `${r(inset + (x - x0) * scale)} ${r(inset + (y1 - y) * scale)}`;
  const lines = (kind: string, attrs: string): string => {
    const mine = edges.flatMap(([u, v], i): [Vec2, Vec2][] =>
      assignment[i] === kind ? [[vertices[u]!, vertices[v]!]] : [],
    );
    const d = joined(mine)
      .map(([a, b]) => `M${P(a)}L${P(b)}`)
      .join('');
    return d ? `<path d="${d}" ${attrs}/>` : '';
  };
  const fold = `stroke="${PRINT.mark}" stroke-width="${PRINT.fold}"`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${r(width)}mm" height="${r(height)}mm" viewBox="0 0 ${r(width)} ${r(height)}" fill="none" stroke-linecap="round" role="img" aria-label="${label}">`,
    `<rect x="${inset}" y="${inset}" width="${r((x1 - x0) * scale)}" height="${r((y1 - y0) * scale)}" fill="${paleOf(model.meta.colorFront)}"/>`,
    lines('F', `stroke="${PRINT.ink}" stroke-width="${PRINT.crease}"`),
    lines('V', `${fold} stroke-dasharray="${PRINT.valleyDash}"`),
    lines('M', `${fold} stroke-dasharray="${PRINT.mountainDash}"`),
    lines('B', `stroke="${PRINT.ink}" stroke-width="${PRINT.edge}" stroke-linecap="square"`),
    '</svg>',
  ].join('');
}
