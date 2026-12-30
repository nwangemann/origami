import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Carp streamer',
  difficulty: 1,
  minutes: 2,
  paper: { shape: 'square', sizeCm: { min: 10, ideal: 15, max: 30 } },
  colorFront: '#C46A5A',
  colorBack: '#F5F1E8',
  // It lies flat on its side and has a top.
  finish: { azimuth: 0, elevation: 66 },
  provenance:
    'A simple fold with no known designer. First found in print in 1960, as a flying carp.',
};

export default meta;
