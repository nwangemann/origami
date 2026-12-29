import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Wallet',
  difficulty: 1,
  minutes: 4,
  // The sheet of `model.ts`: half as long again as it is wide.
  paper: { shape: 'rectangle', aspect: 3 / 2, sizeCm: { min: 10, ideal: 20, max: 40 } },
  colorFront: '#8C5A3C',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance: 'Traditional. First found in a German children’s book of 1876.',
};

export default meta;
