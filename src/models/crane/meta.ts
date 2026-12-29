import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Crane',
  titleJa: '折り鶴',
  difficulty: 2,
  minutes: 10,
  paper: {
    shape: 'square',
    sizeCm: { min: 7.5, ideal: 15, max: 25 },
    weight: 'thin',
    note: 'Thin paper helps at the neck.',
  },
  colorFront: '#34506E',
  colorBack: '#F5F1E8',
  featured: true,
  provenance: 'Traditional. The crane appears in the Hiden Senbazuru Orikata (1797).',
};

export default meta;
