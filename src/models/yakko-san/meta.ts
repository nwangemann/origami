import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Yakko-san',
  difficulty: 2,
  minutes: 6,
  paper: { shape: 'square', sizeCm: { min: 15, ideal: 20, max: 40 } },
  colorFront: '#4B5A8C',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance:
    'Traditional, from Japan. First found in a kindergarten book of 1885, as a puffed-up sparrow.',
};

export default meta;
