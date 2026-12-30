import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'wear',
  pageTitle: 'Fold a fox mask',
  line: 'A sharp fox face with two tall ears, small enough to hold between finger and thumb.',
  finish: ['Draw two narrow eyes on yours.'],
  next: 'none',
  petal: [-0.062, 0.03, 120],
  prints: { waves: 'none', dots: [0.25, 0.34] },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold the face of a fox with two pointed ears from one square of paper, one step at a time, with nothing cut.',
  picture:
    'The face of a fox folded from orange paper stands on a stone slab in a garden of raked sand.',
};
