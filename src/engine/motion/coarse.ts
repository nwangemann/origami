// The paper as it is at a guided or solved phase. A model's states
// live on its final facets, so a step's solve would see every crease later steps add:
// more facets, more vertices and flat creases that are not there yet. A phase's view merges the
// final facets that are still one piece of paper at that phase back into the facet they were cut
// from, and expresses the phase's states on those facets. Pure engine code.
//
// Two final facets are one piece at a phase when the crease between them is not yet made (its
// first creasing step comes later, or never), lies flat in both of the phase's states, and the
// two have the same transform and rank in both. A connected set of such facets is merged when it
// is exactly the final leaves under one facet of the model's tree: that facet's polygon (convex,
// the union of the set) and id stand for it. Any other set keeps its final facets.
import { SNAP } from '../constants.ts';
import { facetOf, rankOf, xfOf } from '../state.ts';
import type { Crease, FlatState, Iso2, Model, Phase, Transition } from '../types.ts';

/**
 * Whether a phase's motion is prepared ahead of playback on a coarse mesh of the paper as it is
 * at that phase: a guide's exact poses, or the solver's frames.
 */
export const isPrepared = (tr: Transition): boolean => tr.kind === 'guided' || tr.kind === 'solved';

/** A guided or solved phase on the facets it has at that moment. */
export interface PhaseView {
  /** The model with `finalLeaves` the phase's facets and only the creases between them. */
  model: Model;
  /** The phase with `from` and `to` on those facets. */
  phase: Phase;
  /** Per facet of `model.finalLeaves` (same order): the model's final leaves it stands for. */
  members: number[][];
  /** The partition's identity: phases with the same key share one coarse mesh. */
  key: string;
}

const sameIso = (a: Iso2, b: Iso2): boolean =>
  Math.abs(a.a - b.a) <= SNAP &&
  Math.abs(a.b - b.b) <= SNAP &&
  Math.abs(a.c - b.c) <= SNAP &&
  Math.abs(a.d - b.d) <= SNAP &&
  Math.abs(a.tx - b.tx) <= SNAP &&
  Math.abs(a.ty - b.ty) <= SNAP;

/** True when final leaves `g` and `h` lie as one piece in `s`. */
const together = (s: FlatState, g: number, h: number): boolean =>
  rankOf(s, g) === rankOf(s, h) && sameIso(xfOf(s, g), xfOf(s, h));

/** The final leaves of the model's tree under facet `id` (itself when it is one). */
function leavesUnder(model: Model, id: number, finals: ReadonlySet<number>): number[] {
  const out: number[] = [];
  for (const f of model.facets) {
    for (let cur: number | null = f.id; cur !== null; cur = facetOf(model.facets, cur).parent) {
      if (cur === id) {
        if (finals.has(f.id)) out.push(f.id);
        break;
      }
    }
  }
  return out;
}

/** The facet of the tree that a merged set stands for, or null when no facet is exactly it. */
function ancestorOf(
  model: Model,
  set: readonly number[],
  finals: ReadonlySet<number>,
): number | null {
  const chain = (id: number): number[] => {
    const out: number[] = [];
    for (let cur: number | null = id; cur !== null; cur = facetOf(model.facets, cur).parent)
      out.push(cur);
    return out;
  };
  // The lowest common ancestor: the first facet on the first member's chain under which every
  // member lies.
  const chains = set.map((id) => new Set(chain(id)));
  const lca = chain(set[0]!).find((a) => chains.every((c) => c.has(a)));
  if (lca === undefined) return null;
  const under = leavesUnder(model, lca, finals);
  return under.length === set.length && under.every((id) => set.includes(id)) ? lca : null;
}

/** The state on the merged facets: each takes its members' (shared) transform and rank. */
function onFacets(
  state: FlatState,
  ids: readonly number[],
  members: readonly number[][],
): FlatState {
  const out: FlatState = {
    leaves: [...ids],
    xf: new Map(ids.map((id, i) => [id, xfOf(state, members[i]![0]!)])),
    rank: new Map(ids.map((id, i) => [id, rankOf(state, members[i]![0]!)])),
    angle: state.angle,
  };
  if (state.shape) out.shape = state.shape;
  if (state.bends) out.bends = state.bends;
  if (state.chained) out.chained = true;
  return out;
}

const views = new WeakMap<Phase, PhaseView>();
const models = new WeakMap<Model, Map<string, Model>>();
const states = new WeakMap<FlatState, Map<string, FlatState>>();

/**
 * The phase on the facets the paper has at that moment. A phase whose facets are all final keeps
 * the model and the phase themselves (key `final`).
 */
export function phaseView(model: Model, phase: Phase): PhaseView {
  const kept = views.get(phase);
  if (kept) return kept;
  const step = model.steps.findIndex((s) => s.phases.includes(phase));
  const finals = new Set(model.finalLeaves);
  // Union–find over the final leaves, joined across creases that are not made yet.
  const parent = new Map(model.finalLeaves.map((id) => [id, id]));
  const find = (id: number): number => {
    let r = id;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(id, r);
    return r;
  };
  for (const c of model.creases) {
    const [g, h] = c.facets;
    const made = c.firstCreasedStep !== null && c.firstCreasedStep <= step;
    const flat =
      (phase.from.angle.get(c.id) ?? 0) === 0 &&
      (phase.to.angle.get(c.id) ?? 0) === 0 &&
      (phase.to.shape?.get(c.id) ?? 0) === 0;
    if (made || !flat || !together(phase.from, g, h) || !together(phase.to, g, h)) continue;
    parent.set(find(g), find(h));
  }
  const sets = new Map<number, number[]>();
  for (const id of model.finalLeaves) {
    const r = find(id);
    if (!sets.has(r)) sets.set(r, []);
    sets.get(r)!.push(id);
  }
  // Each set in the order its first member has among the final leaves.
  const ids: number[] = [];
  const members: number[][] = [];
  for (const set of sets.values()) {
    const anc = set.length > 1 ? ancestorOf(model, set, finals) : null;
    if (anc === null) {
      for (const id of set) {
        ids.push(id);
        members.push([id]);
      }
    } else {
      ids.push(anc);
      members.push(set);
    }
  }
  const order = ids
    .map((_, i) => i)
    .toSorted(
      (a, b) =>
        model.finalLeaves.indexOf(members[a]![0]!) - model.finalLeaves.indexOf(members[b]![0]!),
    );
  const sortedIds = order.map((i) => ids[i]!);
  const sortedMembers = order.map((i) => members[i]!);
  if (sortedMembers.every((m) => m.length === 1)) {
    const view: PhaseView = { model, phase, members: sortedMembers, key: 'final' };
    views.set(phase, view);
    return view;
  }
  const key = sortedMembers.map((m) => m.join('+')).join(',');
  let byKey = models.get(model);
  if (!byKey) {
    byKey = new Map();
    models.set(model, byKey);
  }
  let vm = byKey.get(key);
  if (!vm) {
    const slot = new Map<number, number>();
    sortedMembers.forEach((m, i) => {
      for (const id of m) slot.set(id, sortedIds[i]!);
    });
    const creases: Crease[] = [];
    for (const c of model.creases) {
      const g = slot.get(c.facets[0])!;
      const h = slot.get(c.facets[1])!;
      if (g !== h) creases.push({ ...c, facets: [g, h] });
    }
    vm = { ...model, finalLeaves: sortedIds, creases };
    byKey.set(key, vm);
  }
  const on = (s: FlatState): FlatState => {
    let byState = states.get(s);
    if (!byState) {
      byState = new Map();
      states.set(s, byState);
    }
    let out = byState.get(key);
    if (!out) {
      out = onFacets(s, sortedIds, sortedMembers);
      byState.set(key, out);
    }
    return out;
  };
  const view: PhaseView = {
    model: vm,
    phase: { ...phase, from: on(phase.from), to: on(phase.to) },
    members: sortedMembers,
    key,
  };
  views.set(phase, view);
  return view;
}
