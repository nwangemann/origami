import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Photo corners',
  difficulty: 1,
  minutes: 3,
  paper: { shape: 'square', sizeCm: { min: 10, ideal: 20, max: 40 } },
  colorFront: '#3E6E8E',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance:
    'A simple fold with no known designer. First found in a French children’s booklet of 1932, as a blotter.',
};

export default meta;
