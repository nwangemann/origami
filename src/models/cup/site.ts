import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'use',
  pageTitle: 'Fold a paper cup',
  line: 'A plain cup in seven steps. It holds a little water for a short while.',
  finish: ['Pour a little water into yours: it holds for a short while.'],
  next: {
    to: 'photo-corners',
    why: 'Something else to use: four pockets that hold a photo by its corners.',
  },
  petal: [-0.0155, -0.0325, 120],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a cup from one square of paper, one step at a time, with no scissors and no glue. It holds a little water for a short while.',
  picture:
    'A cup folded from red paper, white inside, stands on a stone slab in a garden of raked sand.',
};
