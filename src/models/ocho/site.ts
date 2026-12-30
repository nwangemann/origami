import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'decorations',
  pageTitle: 'Fold an ocho, the male butterfly',
  line: 'The male of a pair of butterflies that dress sake kettles, with crossed wings.',
  finish: ['Fold a mecho as well: the two butterflies belong together.'],
  next: {
    to: 'mecho',
    why: 'Its pair: the same six folds, then pleated wings in place of crossed ones.',
  },
  petal: [0.0325, 0.0425, 210],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold an ocho, the male paper butterfly of the Japanese sake kettle, from one square of paper, one step at a time, in ten steps.',
  picture:
    'A butterfly with crossed front wings, folded from violet paper, lies on a stone slab in a garden of raked sand.',
};
