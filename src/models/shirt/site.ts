import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'figures',
  pageTitle: 'Fold a paper shirt',
  line: 'A small shirt with wide sleeves and an open front.',
  finish: ['Turn the front edges back a little for a collar, or draw on buttons and a pocket.'],
  next: 'none',
  petal: [0.01, 0.022, 205],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a small shirt with wide sleeves from one square of paper, one step at a time, in thirteen steps.',
  picture:
    'A small shirt folded from blue paper lies flat on a stone slab in a garden of raked sand.',
};
