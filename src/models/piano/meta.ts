import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Piano',
  difficulty: 2,
  minutes: 5,
  paper: { shape: 'square', sizeCm: { min: 10, ideal: 15, max: 30 } },
  colorFront: '#A9765C',
  colorBack: '#F5F1E8',
  // It stands: from lower its front and its keyboard show.
  finish: { elevation: 30 },
  provenance:
    'Traditional, from Europe. First found as a sofa in an American kindergarten guide of about 1882, and as a piano in 1931.',
};

export default meta;
