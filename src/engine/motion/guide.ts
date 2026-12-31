// The contract of a guide (docs/adr/0006-motion-tracks.md): one record holds all the engine needs
// to play a kind of fold from an authored motion. Each guide's file ends with its record, and
// `guides.ts` lists them in the order they are asked. Pure engine code, types only.
import type { FlatState, Model, Phase, Vec2 } from '../types.ts';
import type { PbdMesh } from './pbdMesh.ts';
import type { StackRule } from './stacking.ts';

/** Per facet, the lines the mesh is cut along, in paper space. */
export type FacetCuts = Map<number, [Vec2, Vec2][]>;

/** The layers a stacking rule is made for: a layout's slots, with their heights at both ends. */
export interface StackSlots {
  /** The model and its phase on the final facets (a rig is on the facets of the phase's view). */
  model: Model;
  from: FlatState;
  to: FlatState;
  /** Per slot: its final facet, and its height in the phase's two states, paper units. */
  facets: readonly number[];
  hFrom: Float64Array;
  hTo: Float64Array;
  /** The final facets that some of the view's facets stand for. */
  leaves(ids: Iterable<number>): Set<number>;
}

/**
 * One guide. `R` is its rig: what it reads once from a phase and moves the paper by. A guide sees
 * a phase on its view's facets (`coarse.ts`), never on the final ones, but for its stacking.
 */
export interface Guide<R = unknown> {
  /** The name a compiled phase carries (`Transition`). It is part of the model's baked key. */
  name: string;
  /** The rig of a phase, from its operation and its two states alone, or null: not this fold. */
  find(model: Model, phase: Phase): R | null;
  /** Where the paper bends: the lines both meshes are cut along. Empty when every facet is rigid. */
  cuts(rig: R): FacetCuts;
  /** How many frames the motion needs, when it is not a solve's usual count. */
  count?: number;
  /** `frames + 1` poses, vertexCount × 3 each, plane space, ideal paper. */
  frames(rig: R, phase: Phase, mesh: PbdMesh, frames: number): Float32Array;
  /** The pose at any moment (0..1), for a motion played from the guide (`SolvedMotion.exact`). */
  exact?(rig: R, phase: Phase, mesh: PbdMesh): (t: number, out: Float64Array) => void;
  /** The rule playback gives the layers their heights by (`stacking.ts`). */
  stacking(rig: R, slots: StackSlots): StackRule;
  /** The phase's duration. */
  durationMs: number;
  /**
   * The guide's own numbers, kept out of `constants.ts`: they enter the baked key of the models
   * that play the guide and of no other (`hash.ts`).
   */
  numbers?: Readonly<Record<string, number>>;
}
