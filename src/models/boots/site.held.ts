import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'wear',
  pageTitle: 'Fold a pair of paper boots',
  line: 'Two short boots standing heel to heel, from one square.',
  finish: ['Draw laces or buckles on each side of the slit.'],
  next: 'none',
  petal: 'none',
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a pair of short boots, heel to heel with the toes apart, from one square of paper, in ten steps.',
  picture:
    'A pair of short boots folded from brown paper, toes pointing apart, lies flat on a stone slab in a garden of raked sand.',
};
