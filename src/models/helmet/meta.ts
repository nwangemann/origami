import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Helmet',
  titleJa: '兜',
  difficulty: 1,
  minutes: 5,
  paper: { shape: 'square', sizeCm: { min: 10, ideal: 15, max: 60 } },
  colorFront: '#B8903F',
  colorBack: '#5A4A3A',
  backName: 'brown',
  // It stands and has a front: from farther round one horn hides behind it.
  finish: { azimuth: -30, elevation: 20 },
  provenance:
    'Traditional. A folded helmet of this form appears in Japanese woodblock prints of the 1830s to 1850s; the oldest known diagrams are from 1893.',
};

export default meta;
