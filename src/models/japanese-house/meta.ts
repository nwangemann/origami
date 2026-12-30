import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Japanese house',
  difficulty: 2,
  minutes: 3,
  paper: { shape: 'square', sizeCm: { min: 12, ideal: 15, max: 40 } },
  colorFront: '#54433A',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance:
    'Traditional. First found in a Dutch book of 1863, as a cup and saucer; a house in Japan in 1878.',
};

export default meta;
