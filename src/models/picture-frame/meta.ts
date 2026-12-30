import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Picture frame',
  difficulty: 1,
  minutes: 4,
  paper: { shape: 'rectangle', aspect: 1.3, sizeCm: { min: 13, ideal: 20, max: 30 } },
  colorFront: '#6E5A8E',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance: 'Traditional, from Europe. First found in a French teachers’ journal of 1894.',
};

export default meta;
