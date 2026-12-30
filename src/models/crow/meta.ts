import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Crow',
  difficulty: 2,
  minutes: 4,
  paper: { shape: 'square', sizeCm: { min: 10, ideal: 15, max: 30 } },
  colorFront: '#4A4F5C',
  colorBack: '#F5F1E8',
  // It lies flat on its side and has a top.
  finish: { azimuth: 0, elevation: 60 },
  provenance:
    'A simple fold with no known designer. Drawn in a Japanese children’s magazine in 1927; diagrams from 1931.',
};

export default meta;
