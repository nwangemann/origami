import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Box',
  difficulty: 2,
  minutes: 4,
  // The sheet of `model.ts`: two wide and three high.
  paper: { shape: 'rectangle', aspect: 3 / 2, sizeCm: { min: 12, ideal: 20, max: 30 } },
  colorFront: '#97A05C',
  colorBack: '#F5F1E8',
  provenance: 'Traditional, from Europe. First found in a German kindergarten book of 1873.',
};

export default meta;
