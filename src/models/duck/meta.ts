import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Duck',
  difficulty: 2,
  minutes: 8,
  paper: { shape: 'square', sizeCm: { min: 12, ideal: 15, max: 40 } },
  colorFront: '#C49A45',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance: 'Traditional, from Europe. First found in a German kindergarten book of 1873.',
};

export default meta;
