import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Kite',
  difficulty: 1,
  minutes: 1,
  paper: { shape: 'square', sizeCm: { min: 7.5, ideal: 15, max: 40 } },
  colorFront: '#C9743F',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance: 'Traditional. First found in an American school course of 1892.',
};

export default meta;
