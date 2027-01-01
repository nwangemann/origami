import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Pair of boots',
  difficulty: 2,
  minutes: 6,
  paper: { shape: 'square', sizeCm: { min: 15, ideal: 20, max: 40 } },
  colorFront: '#7F5A45',
  colorBack: '#F5F1E8',
  // From the toes' side, a little off the middle: both boots show, and one throws its shadow.
  finish: { azimuth: 218, elevation: 26 },
  provenance:
    'Traditional. Boots are named in a German kindergarten book of 1869; the fold is drawn in Japan in 1878.',
};

export default meta;
