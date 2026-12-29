import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Rabbit’s head',
  difficulty: 1,
  minutes: 2,
  paper: { shape: 'square', sizeCm: { min: 7.5, ideal: 15, max: 30 } },
  colorFront: '#7E9AC6',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance: 'A simple fold with no known designer. First found in print in 1960.',
};

export default meta;
