import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Butterfly',
  difficulty: 2,
  minutes: 5,
  paper: { shape: 'square', sizeCm: { min: 7.5, ideal: 15, max: 30 } },
  colorFront: '#5F9A5A',
  colorBack: '#F5F1E8',
  // From above and a little to one side, into the open wings.
  finish: { azimuth: -16, elevation: 56 },
  provenance: 'A simple fold with no known designer. First found in a German book of 1961.',
};

export default meta;
