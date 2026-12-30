import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Framed cross',
  difficulty: 1,
  minutes: 6,
  paper: { shape: 'square', sizeCm: { min: 12, ideal: 15, max: 40 } },
  colorFront: '#96568C',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance: 'Traditional, from Europe. First found in a French school book of 1887.',
};

export default meta;
