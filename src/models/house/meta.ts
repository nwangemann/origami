import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'House',
  difficulty: 2,
  minutes: 3,
  paper: { shape: 'square', sizeCm: { min: 10, ideal: 15, max: 30 } },
  colorFront: '#A5603F',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance:
    'Traditional, from Europe. First found in an American kindergarten guide of about 1882.',
};

export default meta;
