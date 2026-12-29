import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'use',
  pageTitle: 'Fold a paper purse',
  line: 'A slim purse with two pockets for coins, from one square.',
  finish: ['Draw the point out of one pocket and slip it into the other, to close the purse.'],
  next: 'none',
  petal: 'none',
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a slim purse with two pockets from one square of paper, one step at a time, in nine steps.',
  picture:
    'A long, slim purse folded from plum-colored paper lies on a stone slab in a garden of raked sand.',
};
