import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Butterfly',
  difficulty: 2,
  minutes: 4,
  paper: { shape: 'square', sizeCm: { min: 7.5, ideal: 15, max: 30 } },
  colorFront: '#5F9A5A',
  colorBack: '#F5F1E8',
  // From above and a little to one side, into the open wings.
  finish: { azimuth: -20, elevation: 48 },
  provenance:
    'A simple fold with no known designer. It resembles a butterfly with a small ear on each wing, first found in a German book of about 1927.',
};

export default meta;
