// A model's unfolded sheet as plain lines: every crease it was given, and its own edge. Pure: no
// three, no DOM. The printed crease pattern and the finished card's keepsake both draw from it.
import { SNAP } from '../engine/constants.ts';
import type { Model, Vec2 } from '../engine/types.ts';
import { creasePattern } from './foldFile.ts';

export type Segment = [Vec2, Vec2];

/**
 * Pieces joined where they run on along one line, so that a crease is one stroke from end to end
 * and not begun again at every point another crease crosses it.
 */
export function joined(pieces: Segment[]): Segment[] {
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
    return out.map(([lo, hi]): Segment => [at(lo), at(hi)]);
  });
}

export interface SheetPattern {
  /** The sheet's box, its longer side 1; the lines lie in it, x to the right and y down. */
  width: number;
  height: number;
  /** Every crease of the finished model, folded or opened again, whichever way it turns. */
  creases: Segment[];
  /** The sheet's own edge. */
  edge: Segment[];
}

/** The whole crease pattern of a model on its unfolded sheet. */
export function sheetPattern(model: Model): SheetPattern {
  const { vertices, edges, assignment } = creasePattern(model);
  const xs = vertices.map((v) => v[0]);
  const ys = vertices.map((v) => v[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const side = Math.max(x1 - x0, y1 - y0);
  const P = ([x, y]: Vec2): Vec2 => [(x - x0) / side, (y1 - y) / side];
  const lines = (isEdge: boolean): Segment[] =>
    joined(
      edges.flatMap(([u, v], i): Segment[] =>
        (assignment[i] === 'B') === isEdge ? [[P(vertices[u]!), P(vertices[v]!)]] : [],
      ),
    );
  return {
    width: (x1 - x0) / side,
    height: (y1 - y0) / side,
    creases: lines(false),
    edge: lines(true),
  };
}

/** Lines as one path's data, on a grid `scale` units to the sheet's longer side. */
export function pathOf(lines: Segment[], scale: number): string {
  const n = (x: number): string => String(Number((x * scale).toFixed(2)));
  return lines.map(([a, b]) => `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`).join('');
}
