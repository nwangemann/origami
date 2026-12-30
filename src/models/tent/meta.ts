import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Tent',
  difficulty: 1,
  minutes: 3,
  paper: { shape: 'square', sizeCm: { min: 7.5, ideal: 15, max: 30 } },
  colorFront: '#6E8F5E',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance: 'A simple fold with no known designer. First found in print in 1959.',
};

export default meta;
