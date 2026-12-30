import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Rowboat',
  difficulty: 1,
  minutes: 3,
  // The sheet of `model.ts`: any sheet about half as long again as it is wide.
  paper: { shape: 'rectangle', aspect: 7 / 5, sizeCm: { min: 10, ideal: 20, max: 40 } },
  colorFront: '#3F7D72',
  colorBack: '#F5F1E8',
  finish: { azimuth: -30, elevation: 30 },
  provenance:
    'Traditional, from Europe. First found in a French school book of 1893, as a “petit bateau”.',
};

export default meta;
