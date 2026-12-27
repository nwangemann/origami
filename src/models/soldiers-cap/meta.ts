import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Soldier’s cap',
  difficulty: 2,
  minutes: 4,
  paper: { shape: 'square', sizeCm: { min: 10, ideal: 15, max: 50 } },
  colorFront: '#5F7A42',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance:
    'Traditional, from Europe. First found drawn in an American kindergarten guide of about 1882.',
};

export default meta;
