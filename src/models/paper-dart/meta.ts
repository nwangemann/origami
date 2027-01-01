import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Paper dart',
  difficulty: 1,
  minutes: 3,
  // A4's proportions.
  paper: { shape: 'rectangle', aspect: Math.SQRT2, sizeCm: { min: 14.8, ideal: 21, max: 29.7 } },
  colorFront: '#6C8FA3',
  colorBack: '#F5F1E8',
  // From above and one side, to show the level wings and the body under them.
  finish: { azimuth: -35, elevation: 35 },
  provenance:
    'Traditional, from Europe. First found with a picture and instructions in a London boys’ book of 1859.',
};

export default meta;
