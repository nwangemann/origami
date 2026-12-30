import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Double boat',
  difficulty: 2,
  minutes: 6,
  paper: { shape: 'square', sizeCm: { min: 12, ideal: 15, max: 40 } },
  colorFront: '#3B6A9A',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance: 'Traditional, from Europe. First found pictured in a French paper of 1832.',
};

export default meta;
