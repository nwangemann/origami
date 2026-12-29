import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Cup',
  titleJa: '折り紙のコップ',
  difficulty: 1,
  minutes: 3,
  paper: { shape: 'square', sizeCm: { min: 10, ideal: 15, max: 30 } },
  colorFront: '#9E3B2F',
  colorBack: '#F5F1E8',
  // An open vessel: from lower its rim hides its inside.
  finish: { elevation: 22 },
  provenance: 'Traditional.',
};

export default meta;
