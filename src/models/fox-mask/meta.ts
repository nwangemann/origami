import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Fox mask',
  difficulty: 2,
  minutes: 6,
  paper: { shape: 'square', sizeCm: { min: 10, ideal: 15, max: 30 } },
  colorFront: '#DB8A4C',
  colorBack: '#F5F1E8',
  // Square on to the face, which leans back by the elevation and faces this azimuth (`model.ts`):
  // the paper behind it is edge on and hidden.
  finish: { azimuth: 35, elevation: 35 },
  provenance: 'Traditional, from Japan. First found in a Japanese school manual of 1905.',
};

export default meta;
