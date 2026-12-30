import { defineModel } from '../../engine/dsl/index.ts';
import type { ModelMeta } from '../../engine/types.ts';
import { preliminaryBase } from './steps.ts';

// The preliminary (square) base alone, as the crane begins. A lab-only model.
export default defineModel('prelim', (m) => {
  m.start({ paper: 'square', side: 'front-up' });
  preliminaryBase(m);
});

export const meta: ModelMeta = {
  title: 'Preliminary base',
  difficulty: 1,
  minutes: 3,
  paper: { shape: 'square', sizeCm: { min: 7.5, ideal: 15, max: 30 } },
  colorFront: '#34506E',
  colorBack: '#F5F1E8',
  provenance: 'Traditional.',
};
