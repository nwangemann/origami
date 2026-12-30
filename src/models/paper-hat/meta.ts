import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Paper hat',
  difficulty: 1,
  minutes: 4,
  // The sheet of `model.ts`: any sheet about half as long again as it is wide.
  paper: { shape: 'rectangle', aspect: 7 / 5, sizeCm: { min: 10, ideal: 15, max: 60 } },
  colorFront: '#5E7F6A',
  colorBack: '#F5F1E8',
  finish: { azimuth: -30, elevation: 20 },
  provenance:
    'Traditional, from Europe, with no known designer. The oldest known drawing of the hat is from a French paper of 1832; the oldest diagrams found are in a German book of 1864.',
};

export default meta;
