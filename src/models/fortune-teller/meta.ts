import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Fortune teller',
  difficulty: 1,
  minutes: 5,
  paper: { shape: 'square', sizeCm: { min: 10, ideal: 15, max: 30 } },
  colorFront: '#8A6A92',
  colorBack: '#F5F1E8',
  // An open form: from lower its near pockets hide the others.
  finish: { elevation: 32 },
  provenance:
    'Traditional. Known in Europe as the salt cellar since at least 1859, pictured in 1876; the fortune-telling game came later.',
};

export default meta;
