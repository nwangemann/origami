import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Pair of boots',
  difficulty: 2,
  minutes: 5,
  paper: { shape: 'square', sizeCm: { min: 15, ideal: 20, max: 40 } },
  colorFront: '#7F5A45',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance:
    'Traditional. Boots are named in a German kindergarten book of 1869; the fold is drawn in Japan in 1878.',
};

export default meta;
