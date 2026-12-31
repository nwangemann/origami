import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Paper boat',
  difficulty: 2,
  minutes: 7,
  // The sheet of `model.ts`: any sheet about half as long again as it is wide.
  paper: { shape: 'rectangle', aspect: 7 / 5, sizeCm: { min: 15, ideal: 20, max: 60 } },
  colorFront: '#B0563A',
  colorBack: '#F5F1E8',
  finish: { azimuth: -30, elevation: 24 },
  provenance:
    'Traditional, from Europe, with no known designer. The oldest instructions found are from 1840.',
};

export default meta;
