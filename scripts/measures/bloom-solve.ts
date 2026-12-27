// A measure of the bake (`../bake-store.ts`): a bloom's solve, the longest task of a bake.
// `bloom.ts` reads the solve's inputs from the model and hands them over.
import {
  solveBloom,
  type BloomInputs,
  type SolvedBloom,
} from '../../src/engine/motion/bloomSolve.ts';
import type { Measure } from '../bake-store.ts';

export const bloomSolveMeasure: Measure<BloomInputs, SolvedBloom> = {
  name: 'bloom solve',
  url: import.meta.url,
  run: solveBloom,
};
