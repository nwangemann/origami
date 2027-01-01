import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'figures',
  pageTitle: 'Fold a paper yakko-san',
  line: 'A samurai’s servant in a wide-sleeved coat.',
  finish: ['Draw a face on the pointed head, and a crest on each sleeve.'],
  next: {
    to: 'shirt',
    step: 11,
    why: 'Keep your yakko-san: the shirt opens its fourth square and folds in half.',
  },
  petal: [0.0125, 0, 205],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a yakko-san, a samurai’s servant in a wide-sleeved coat, from one square of paper, step by step.',
  picture:
    'A yakko-san folded from indigo paper, with two square sleeves and a pointed head, lies on a stone slab in a garden of raked sand.',
};
