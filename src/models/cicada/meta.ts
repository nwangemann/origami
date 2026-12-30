import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Cicada',
  titleJa: '蝉',
  difficulty: 1,
  minutes: 4,
  paper: { shape: 'square', sizeCm: { min: 10, ideal: 15, max: 30 } },
  colorFront: '#7B8257',
  colorBack: '#F5F1E8',
  // It lies flat and has a front.
  finish: { azimuth: 0, elevation: 60 },
  provenance:
    'Traditional. A cicada folded this way is diagrammed in the Kan no mado (about 1845).',
};

export default meta;
