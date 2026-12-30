import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'animals',
  pageTitle: 'Fold a paper pig',
  line: 'A pig on four legs, taught in European kindergartens since the 1860s.',
  finish: ['Open the body a little, spread the legs, and try standing it up.'],
  next: {
    to: 'pinwheel',
    why: 'A new start, the windmill base: all four edges come to the middle at once.',
  },
  petal: [0.0375, -0.015, 205],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a pig with four legs, a snout and a tail from one square of paper, one step at a time.',
  picture:
    'A pig with a pointed snout, short legs and a small tail, folded from pink paper, lies on a stone slab in a garden of raked sand.',
};
