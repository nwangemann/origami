import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Envelope',
  difficulty: 1,
  minutes: 2,
  paper: { shape: 'square', sizeCm: { min: 10, ideal: 20, max: 30 } },
  colorFront: '#B0727A',
  colorBack: '#F5F1E8',
  // From low enough in front that the open flap shows its white side.
  finish: { azimuth: -14, elevation: 50 },
  provenance:
    'Traditional. A square envelope folded this way is in a German kindergarten book of 1863.',
};

export default meta;
