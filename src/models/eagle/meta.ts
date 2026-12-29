import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Eagle',
  difficulty: 1,
  minutes: 4,
  paper: { shape: 'square', sizeCm: { min: 12, ideal: 18, max: 30 } },
  colorFront: '#7A5638',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance: 'Traditional. First found with diagrams in a Chinese paperfolding book of 1914.',
};

export default meta;
