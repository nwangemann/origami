import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Mecho butterfly',
  difficulty: 2,
  minutes: 5,
  paper: { shape: 'square', sizeCm: { min: 10, ideal: 15, max: 30 } },
  colorFront: '#B5677D',
  colorBack: '#F5F1E8',
  // It lies flat and has a top.
  finish: { azimuth: 0, elevation: 66 },
  provenance:
    'Traditional. Paper butterflies on sake kettles are pictured in a Japanese book of 1692; the oldest diagrams found are from 1885.',
};

export default meta;
