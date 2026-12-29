import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'boats',
  pageTitle: 'Fold a paper double boat',
  line: 'Two hulls side by side, from the same base as the pinwheel.',
  finish: ['Open the fold a little and stand it up: two boats, joined along one side.'],
  next: 'none',
  petal: 'none',
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a double boat, two hulls joined side by side, from one square of paper, one step at a time.',
  picture:
    'A double boat folded from blue paper lies flat on a stone slab in a garden of raked sand.',
};
