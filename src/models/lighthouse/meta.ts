import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Lighthouse bookmark',
  difficulty: 2,
  minutes: 4,
  paper: { shape: 'rectangle', aspect: 3, sizeCm: { min: 4, ideal: 6, max: 10 } },
  colorFront: '#A8483C',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance: 'Traditional. First found in a Chinese paperfolding book of 1917.',
};

export default meta;
