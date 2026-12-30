import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Pinwheel',
  difficulty: 2,
  minutes: 6,
  paper: { shape: 'square', sizeCm: { min: 12, ideal: 15, max: 40 } },
  colorFront: '#4C8C93',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance:
    'Traditional, from Europe. First named in a German kindergarten book of 1848, as a mill.',
};

export default meta;
