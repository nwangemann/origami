import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Purse',
  difficulty: 1,
  minutes: 3,
  paper: { shape: 'square', sizeCm: { min: 15, ideal: 20, max: 40 } },
  colorFront: '#7D3F56',
  colorBack: '#F5F1E8',
  // It lies flat and looks straight up.
  finish: { azimuth: 0, elevation: 66 },
  provenance:
    'Traditional. First found in a German book of paper crafts of 1910, as a “Portemonnaie”.',
};

export default meta;
