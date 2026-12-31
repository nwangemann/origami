// The unfolded sheet with every crease, as an SVG string in millimeters: valleys and mountains as
// the printed page draws them. Pure: no three, no DOM.
import { SNAP } from '../engine/constants.ts';
import type { Model, Vec2 } from '../engine/types.ts';
import { creasePattern } from './foldFile.ts';
import { paleOf } from './flatDrawing.ts';
import { PRINT } from './numbers.ts';

/**
 * The pattern's edges of one assignment joined where they run on along one line, so that a line's
 * dashes are not begun again at every point another crease crosses it.
 */
function joined(pieces: [Vec2, Vec2][]): [Vec2, Vec2][] {
  const lines: { p: Vec2; d: Vec2; spans: [number, number][] }[] = [];
  for (const [a, b] of pieces) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < SNAP) continue;
    const off = (l: (typeof lines)[number], q: Vec2): number =>
      Math.abs((q[0] - l.p[0]) * l.d[1] - (q[1] - l.p[1]) * l.d[0]);
    let on = lines.find((l) => off(l, a) < 1e-6 && off(l, b) < 1e-6);
    if (!on) {
      on = { p: a, d: [(b[0] - a[0]) / length, (b[1] - a[1]) / length], spans: [] };
      lines.push(on);
    }
    const { p, d } = on;
    const t = (q: Vec2): number => (q[0] - p[0]) * d[0] + (q[1] - p[1]) * d[1];
    on.spans.push([Math.min(t(a), t(b)), Math.max(t(a), t(b))]);
  }
  return lines.flatMap(({ p, d, spans }) => {
    const out: [number, number][] = [];
    for (const [lo, hi] of spans.toSorted((s, u) => s[0] - u[0])) {
      const last = out.at(-1);
      if (last && lo <= last[1] + 1e-6) last[1] = Math.max(last[1], hi);
      else out.push([lo, hi]);
    }
    const at = (t: number): Vec2 => [p[0] + d[0] * t, p[1] + d[1] * t];
    return out.map(([lo, hi]): [Vec2, Vec2] => [at(lo), at(hi)]);
  });
}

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
