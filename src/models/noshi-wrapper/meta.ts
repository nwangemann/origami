import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Noshi wrapper',
  difficulty: 1,
  minutes: 3,
  // The sheet of `model.ts`: the proportions of A4.
  paper: { shape: 'rectangle', aspect: Math.SQRT2, sizeCm: { min: 10, ideal: 21, max: 30 } },
  colorFront: '#9C4A5E',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance:
    'Traditional. A small packet; first found with diagrams, as a salt wrap, in a Japanese school handicraft book of 1903.',
};

export default meta;
