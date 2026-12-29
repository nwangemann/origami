import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'decorations',
  pageTitle: 'Fold a mecho, the female butterfly',
  line: 'The female of a pair of butterflies that dress sake kettles, with pleated wings.',
  finish: ['Fold an ocho as well: the two butterflies belong together.'],
  next: 'none',
  petal: [0.04, 0.04, 200],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a mecho, the female paper butterfly of the Japanese sake kettle, from one square of paper, one step at a time, in twelve steps.',
  picture:
    'A butterfly with pleated wings, folded from rose paper, lies on a stone slab in a garden of raked sand.',
};
