// Writes each model in the catalog as a FOLD file (spec v1.2) in exports/<id>.fold.
//   node scripts/export-fold.ts [id ...]
// The mapping is documented in docs/engine.md ("FOLD export").
import { mkdirSync, writeFileSync } from 'node:fs';
import { compile } from '../src/engine/compile.ts';
import { EPS, SNAP } from '../src/engine/constants.ts';
import { apply, isUpFacing } from '../src/engine/geom/iso.ts';
import { containsPoint, overlaps, transformPoly } from '../src/engine/geom/poly.ts';
import { facetOf, rankOf, xfOf } from '../src/engine/state.ts';
import type { Bend, FlatState, Model, Vec2 } from '../src/engine/types.ts';
import { catalog } from '../src/models/index.ts';

const OUT_DIR = new URL('../exports/', import.meta.url);
/** Decimal places kept in coordinates (well below SNAP). */
const DIGITS = 10;

const round = (x: number): number => {
  const r = Number(x.toFixed(DIGITS));
  return r === 0 ? 0 : r;
};
const key = (p: Vec2): string => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;

/** Distance from `p` to segment `a`–`b`, and the parameter along it. */
function onSegment(p: Vec2, a: Vec2, b: Vec2): number | null {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return null;
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  if (t <= SNAP || t >= 1 - SNAP) return null;
  const d = Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
  return d <= SNAP ? t : null;
}

interface Built {
  vertices: Vec2[];
  edges: [number, number][];
  assignment: string[];
  /** The crease behind each edge (null for the sheet's boundary). */
  edgeCrease: (number | null)[];
  faces: number[][];
  /** Face index → facet id. */
  faceFacet: number[];
}

/** The crease pattern on the final topology, with T-junctions resolved. */
function buildPattern(model: Model): Built {
  const index = new Map<string, number>();
  const vertices: Vec2[] = [];
  const vid = (p: Vec2): number => {
    const k = key(p);
    let i = index.get(k);
    if (i === undefined) {
      i = vertices.length;
      index.set(k, i);
      vertices.push([round(p[0]), round(p[1])]);
    }
    return i;
  };
  const polys = model.finalLeaves.map((id) => facetOf(model.facets, id).poly);
  for (const poly of polys) for (const p of poly) vid(p);

  // Each facet's vertex ring with every other vertex that lies on one of its edges inserted.
  const rings = polys.map((poly) =>
    poly.flatMap((a, i) => {
      const b = poly[(i + 1) % poly.length]!;
      const between = vertices
        .map((v) => ({ v, t: onSegment(v, a, b) }))
        .filter((x): x is { v: Vec2; t: number } => x.t !== null)
        .toSorted((x, y) => x.t - y.t)
        .map((x) => vid(x.v));
      return [vid(a), ...between];
    }),
  );

  // Edges: each facet's ring edge, with the facets that own it.
  const owners = new Map<string, { u: number; v: number; facets: number[] }>();
  rings.forEach((ring, fi) => {
    ring.forEach((u, i) => {
      const v = ring[(i + 1) % ring.length]!;
      const k = u < v ? `${u}-${v}` : `${v}-${u}`;
      const e = owners.get(k) ?? { u: Math.min(u, v), v: Math.max(u, v), facets: [] };
      e.facets.push(model.finalLeaves[fi]!);
      owners.set(k, e);
    });
  });

  const edges: [number, number][] = [];
  const assignment: string[] = [];
  const edgeCrease: (number | null)[] = [];
  for (const e of owners.values()) {
    const a = vertices[e.u]!;
    const b = vertices[e.v]!;
    const mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let creaseId: number | null = null;
    if (e.facets.length === 2) {
      const [f, g] = e.facets as [number, number];
      const c = model.creases.find(
        (cr) =>
          ((cr.facets[0] === f && cr.facets[1] === g) ||
            (cr.facets[0] === g && cr.facets[1] === f)) &&
          onSegmentClosed(mid, cr.a, cr.b),
      );
      creaseId = c?.id ?? null;
    }
    edges.push([e.u, e.v]);
    edgeCrease.push(creaseId);
    if (e.facets.length === 1) assignment.push('B');
    else {
      const angle = lastFoldAngle(model, creaseId);
      assignment.push(angle > 0 ? 'V' : angle < 0 ? 'M' : 'F');
    }
  }
  return {
    vertices,
    edges,
    assignment,
    edgeCrease,
    faces: rings,
    faceFacet: [...model.finalLeaves],
  };
}

function onSegmentClosed(p: Vec2, a: Vec2, b: Vec2): boolean {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len === 0) return false;
  const cross = Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / len;
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (len * len);
  return cross <= SNAP && t >= -SNAP && t <= 1 + SNAP;
}

/** The crease's angle in the last state in which it is folded (0 when it never is). */
function lastFoldAngle(model: Model, creaseId: number | null): number {
  if (creaseId === null) return 0;
  for (const s of model.states.toReversed()) {
    const a = s.angle.get(creaseId) ?? 0;
    if (a !== 0) return a;
  }
  return 0;
}

/** Each pattern vertex's plane position in a state (any facet that holds it; closure makes them agree). */
function foldedCoords(model: Model, built: Built, state: FlatState): Vec2[] {
  return built.vertices.map((v) => {
    const id = state.leaves.find((f) => containsPoint(facetOf(model.facets, f).poly, v, EPS * 10));
    if (id === undefined) throw new Error(`vertex ${key(v)} lies on no facet`);
    const p = apply(xfOf(state, id), v);
    return [round(p[0]), round(p[1])] as Vec2;
  });
}

/** [f, g, s] for each overlapping pair, in face indices; see docs/engine.md. */
function faceOrders(model: Model, built: Built, state: FlatState): [number, number, number][] {
  const out: [number, number, number][] = [];
  const polys = built.faceFacet.map((id) =>
    transformPoly(xfOf(state, id), facetOf(model.facets, id).poly),
  );
  for (let f = 0; f < polys.length; f++) {
    for (let g = f + 1; g < polys.length; g++) {
      if (!overlaps(polys[f]!, polys[g]!)) continue;
      const rf = rankOf(state, built.faceFacet[f]!);
      const rg = rankOf(state, built.faceFacet[g]!);
      if (rf === rg) continue;
      // +1: f lies above g along f's own normal (+z for a face that faces up, −z for one turned over).
      const up = isUpFacing(xfOf(state, built.faceFacet[f]!));
      out.push([f, g, rf > rg === up ? 1 : -1]);
    }
  }
  return out;
}

/** Lines inside faces that a state's paper is bent along without a crease (docs/engine.md). */
const bendsOf = (built: Built, bends: readonly Bend[]): object[] =>
  bends.map((b) => ({
    face: built.faceFacet.indexOf(b.facet),
    coords: [b.a, b.b].map((p) => [round(p[0]), round(p[1])]),
    foldAngle: round(b.angle),
  }));

function toFold(model: Model): object {
  const built = buildPattern(model);
  const finalAngles = built.edgeCrease.map((c) => (c === null ? 0 : lastFoldAngle(model, c)));
  const frames = model.steps.map((step, k) => {
    const state = model.states[k + 1]!;
    return {
      frame_title: step.id,
      frame_classes: ['foldedForm'],
      frame_parent: 0,
      frame_inherit: true,
      vertices_coords: foldedCoords(model, built, state),
      edges_foldAngle: built.edgeCrease.map((c) => (c === null ? 0 : (state.angle.get(c) ?? 0))),
      faceOrders: faceOrders(model, built, state),
      'origami:text': step.text,
      ...(step.tip ? { 'origami:tip': step.tip } : {}),
      'origami:step': step.id,
      ...(state.bends ? { 'origami:bends': bendsOf(built, state.bends) } : {}),
    };
  });
  return {
    file_spec: 1.2,
    file_creator: 'Origami (fold engine)',
    file_title: model.title,
    file_classes: ['singleModel'],
    frame_title: `${model.title}: crease pattern`,
    frame_classes: ['creasePattern'],
    vertices_coords: built.vertices,
    edges_vertices: built.edges,
    edges_assignment: built.assignment,
    edges_foldAngle: finalAngles,
    faces_vertices: built.faces,
    'origami:model': model.id,
    'origami:sheet': model.sheet,
    file_frames: frames,
  };
}

const wanted = process.argv.slice(2);
mkdirSync(OUT_DIR, { recursive: true });
for (const entry of catalog) {
  if (wanted.length && !wanted.includes(entry.id)) continue;
  const { definition, meta } = await entry.load();
  const model = compile(definition, meta);
  const text = JSON.stringify(toFold(model));
  const file = new URL(`${entry.id}.fold`, OUT_DIR);
  writeFileSync(file, text + '\n');
  console.log(
    `${entry.id}: ${model.steps.length} frames, ${text.length} bytes -> exports/${entry.id}.fold`,
  );
}
