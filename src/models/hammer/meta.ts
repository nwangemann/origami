import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Hammer',
  difficulty: 1,
  minutes: 2,
  // The sheet of `model.ts`: twice as long as it is wide.
  paper: { shape: 'rectangle', aspect: 2, sizeCm: { min: 8, ideal: 10, max: 20 } },
  colorFront: '#5C6670',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance:
    'Traditional, from Europe. First found in an American kindergarten guide of about 1882.',
};

export default meta;
