import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Stairs',
  difficulty: 2,
  minutes: 5,
  // The sheet of `model.ts`: half a square, a long edge toward the folder.
  paper: { shape: 'rectangle', aspect: 2, sizeCm: { min: 15, ideal: 30, max: 60 } },
  colorFront: '#B98A5E',
  colorBack: '#F5F1E8',
  finish: { azimuth: -42, elevation: 32 },
  provenance:
    'Traditional, from Europe. First found in a French book of handwork for children of 1889, as a stepladder.',
};

export default meta;
