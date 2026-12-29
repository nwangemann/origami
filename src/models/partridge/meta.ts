import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Partridge',
  difficulty: 2,
  minutes: 4,
  paper: { shape: 'square', sizeCm: { min: 10, ideal: 15, max: 30 } },
  colorFront: '#96694A',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance:
    'Traditional. First found with diagrams in a Japanese school handicraft book of 1904.',
};

export default meta;
