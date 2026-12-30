import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Paper lantern',
  difficulty: 2,
  minutes: 5,
  paper: { shape: 'square', sizeCm: { min: 15, ideal: 20, max: 40 } },
  colorFront: '#D2B648',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance: 'Traditional, from Japan. First found as a lantern in a kindergarten book of 1885.',
};

export default meta;
