import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Cocked-hat note',
  difficulty: 2,
  minutes: 3,
  // The sheet of `model.ts`: seven wide and eleven high.
  paper: { shape: 'rectangle', aspect: 11 / 7, sizeCm: { min: 10, ideal: 14, max: 21 } },
  // The pink of the notes in old novels: the pocket's edge and the slants show on it.
  colorFront: '#CC9A9C',
  colorBack: '#F5F1E8',
  // A little to one side, so that the pocket's edge catches the light.
  finish: { azimuth: -14, elevation: 50 },
  provenance:
    'Traditional. A note folded to a triangle survives from 1826; an American children’s magazine of 1888 draws the folds.',
};

export default meta;
