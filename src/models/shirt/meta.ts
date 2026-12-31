import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Shirt',
  difficulty: 2,
  minutes: 6,
  paper: { shape: 'square', sizeCm: { min: 15, ideal: 20, max: 40 } },
  colorFront: '#4E7FA6',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance: 'Traditional. First found under this name in a German children’s book of 1876.',
};

export default meta;
