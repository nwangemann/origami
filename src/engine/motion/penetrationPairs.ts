// Which facets the layer measure (`penetration.ts`) holds to one side of each other in a phase,
// read from the model's states. It is apart from the measure, which reads a posed mesh and the
// pairs alone and so imports nothing of the model.
import { boxLandings } from '../box.ts';
import { det } from '../geom/iso.ts';
import { overlaps } from '../geom/poly.ts';
import { planePoly, rankOf, xfOf } from '../state.ts';
import type { FlatState, Model, Phase } from '../types.ts';
import { chainStack } from './chain.ts';
import { isPrepared } from './coarse.ts';
import { movingFacets } from './focus.ts';
import type { Pair, PenetrationMesh, PenetrationRig } from './penetration.ts';

const sideOf = (s: FlatState, id: number): 1 | -1 => (det(xfOf(s, id)) > 0 ? 1 : -1);

/** The order of two facets where they overlap in `state`, or 0 when they do not overlap. */
function orderIn(model: Model, state: FlatState, f: number, g: number): number {
  if (!overlaps(planePoly(model.facets, state, f), planePoly(model.facets, state, g))) return 0;
  return Math.sign(rankOf(state, f) - rankOf(state, g));
}

/** True when f lies on top of g in both of a phase's states, on opposite sides of g's front. */
function sidesChange(model: Model, phase: Phase, f: number, g: number): boolean {
  const a = orderIn(model, phase.from, f, g) * sideOf(phase.from, g);
  const b = orderIn(model, phase.to, f, g) * sideOf(phase.to, g);
  return a !== 0 && b !== 0 && a !== b;
}

/**
 * The pairs of facets (leaf ids, smaller first) whose order changes in a solved phase: they lie on
 * top of each other in both its `from` and `to` states, one on opposite sides of the other's front.
 * Such a pair must part and pass round each other on the way; the measure below skips it.
 */
export function orderChangingPairs(model: Model, phase: Phase): [number, number][] {
  const out: [number, number][] = [];
  if (!isPrepared(phase.transition)) return out;
  const leaves = phase.from.leaves.toSorted((x, y) => x - y);
  for (const f of leaves) {
    for (const g of leaves) {
      if (g <= f) continue;
      if (sidesChange(model, phase, f, g) || sidesChange(model, phase, g, f)) out.push([f, g]);
    }
  }
  return out;
}

/**
 * Prepares the measure for one phase. A hinge phase measures every (moving, staying) facet pair
 * that overlaps in both the phase's `from` and `to` states, both ways round; a guided or solved
 * phase every such pair of facets, moving or not (its whole stack may move). Each pair keeps the
 * side of the other facet's front that both states give. A pair whose two states give different
 * sides is skipped (as when both layers turn over in a reverse fold, keeping their order on the
 * table but changing faces), and so is a pair that overlaps at one end only: on its way there or
 * back the paper is beside the other facet's plane on either side without crossing it, so an
 * order taken from that end misreads it. Whether such paper passes through is what the direct
 * test (`passThrough`) answers. A shape of a chain measures every pair that touches as it starts or
 * ends, at its height there: layers that land from afar are found on the wrong side only near the
 * paper they land on. A global phase turns the model rigidly, so it has no pairs; only
 * the slab is measured for it.
 */
export function penetrationRig(model: Model, phase: Phase, mesh: PenetrationMesh): PenetrationRig {
  const pairs: Pair[] = [];
  const tr = phase.transition;
  const slot = new Map(mesh.facets.map((id, i) => [id, i]));
  const add = (f: number, g: number): void => {
    // f's paper is on g's front when it lies above a front-up g (or below a turned-over one).
    const a = orderIn(model, phase.from, f, g) * sideOf(phase.from, g);
    const b = orderIn(model, phase.to, f, g) * sideOf(phase.to, g);
    if (a === 0 || a !== b) return;
    pairs.push({ f: slot.get(f)!, g: slot.get(g)!, side: a as 1 | -1 });
  };
  if (tr.kind === 'hinge' || tr.kind === 'hinges') {
    const moving = movingFacets(phase);
    for (const m of moving) {
      for (const s of phase.from.leaves) {
        if (moving.has(s)) continue;
        add(m, s);
        add(s, m);
      }
    }
  } else if (tr.kind === 'open' && tr.chain) {
    // Layers that part or land in space keep the side of each other they lie on there.
    const { start, end } = chainStack(model, phase);
    const sides = new Map<string, Pair>();
    const crossed = new Set<string>();
    for (const c of [...start, ...end])
      for (const [f, g, up] of [
        [c.f, c.g, c.above],
        [c.g, c.f, -c.above * c.facing],
      ] as const) {
        const side = (up * sideOf(phase.from, g)) as 1 | -1;
        const key = `${f}/${g}`;
        if ((sides.get(key)?.side ?? side) !== side) crossed.add(key);
        sides.set(key, { f: slot.get(f)!, g: slot.get(g)!, side });
      }
    for (const [key, pair] of sides) if (!crossed.has(key)) pairs.push(pair);
  } else if (tr.kind === 'open' && tr.box) {
    // Layers that lie on each other in the strip keep their sides, and a gusset turned over onto
    // its end has the end's paper on the side that faced up: so what lay under it is on neither
    // side of it all the way.
    const landings = boxLandings(model.facets, phase.from, tr.box);
    const landed = new Set(landings.map(([f, g]) => `${g}/${f}`));
    const leaves = phase.from.leaves;
    for (const f of leaves)
      for (const g of leaves) if (f !== g && !landed.has(`${f}/${g}`)) add(f, g);
    for (const [f, g] of landings) {
      if (orderIn(model, phase.from, f, g) !== 0) continue;
      pairs.push({ f: slot.get(f)!, g: slot.get(g)!, side: sideOf(phase.from, g) });
      pairs.push({ f: slot.get(g)!, g: slot.get(f)!, side: sideOf(phase.from, f) });
    }
  } else if (isPrepared(tr)) {
    const leaves = phase.from.leaves;
    for (const f of leaves) for (const g of leaves) if (f !== g) add(f, g);
  }
  const targets = [...new Set(pairs.map((p) => p.g))];
  const byTarget = targets.map((g) => ({ g, sources: pairs.filter((p) => p.g === g) }));
  return { pairs, targets, byTarget };
}
