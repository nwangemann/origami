import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Pajarita',
  difficulty: 2,
  minutes: 8,
  paper: { shape: 'square', sizeCm: { min: 12, ideal: 15, max: 40 } },
  colorFront: '#8E4B6A',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance: 'Traditional, from Europe. First found in a French painting shown in Paris in 1801.',
};

export default meta;
