import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Swan',
  difficulty: 2,
  minutes: 5,
  paper: { shape: 'square', sizeCm: { min: 10, ideal: 15, max: 30 } },
  colorFront: '#5F7F95',
  colorBack: '#F5F1E8',
  // It lies flat on its side and has a top.
  finish: { azimuth: 0, elevation: 60 },
  provenance: 'A simple fold with no known author, in print since 1944.',
};

export default meta;
