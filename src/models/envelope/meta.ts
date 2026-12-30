import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Envelope',
  difficulty: 1,
  minutes: 2,
  paper: { shape: 'square', sizeCm: { min: 10, ideal: 20, max: 30 } },
  colorFront: '#B0727A',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance:
    'Traditional. A square envelope folded this way is in a German kindergarten book of 1863.',
};

export default meta;
