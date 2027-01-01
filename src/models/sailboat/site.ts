import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'boats',
  pageTitle: 'Fold a paper sailboat',
  line: 'Two tall sails over a narrow hull, in five easy folds.',
  finish: ['Write a number on a sail, and fold a few more for a race.'],
  next: {
    to: 'whale',
    why: 'It starts from the kite again and adds one new fold: an inside reverse fold for the tail.',
  },
  petal: [0.01, -0.012, 200],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a sailboat with two tall sails from one square of paper, one step at a time, in five easy folds.',
  picture: 'A sailboat folded from blue paper lies on a stone slab in a garden of raked sand.',
};
