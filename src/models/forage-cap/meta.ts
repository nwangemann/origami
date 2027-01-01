import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Forage cap',
  difficulty: 1,
  minutes: 3,
  paper: { shape: 'rectangle', aspect: 7 / 5, sizeCm: { min: 10, ideal: 30, max: 60 } },
  colorFront: '#A39560',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance:
    'A simple fold with no known designer. First found in an English book of 1920, as an army forage cap.',
};

export default meta;
