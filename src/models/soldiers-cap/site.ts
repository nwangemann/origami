import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'wear',
  pageTitle: 'Fold a paper soldier’s cap',
  line: 'A wide, pointed cap with a folded badge on the front.',
  finish: ['Fold more in other colors, and set them in a row.'],
  next: {
    to: 'ocho',
    why: 'It begins with the same six folds, then becomes a butterfly with crossed wings.',
  },
  petal: [0.035, 0.0575, 200],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a soldier’s cap with a badge on the front from one square of paper, one step at a time, in ten steps.',
  picture:
    'A wide, pointed cap folded from green paper lies on a stone slab in a garden of raked sand.',
};
