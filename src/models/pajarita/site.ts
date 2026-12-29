import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'birds',
  pageTitle: 'Fold a paper pajarita',
  line: 'The little paper bird of Spain and France, from the same base as the pinwheel.',
  finish: ['Turn it over, and the bird looks the other way.'],
  next: {
    to: 'duck',
    why: 'It begins with the pajarita’s first eight steps; the two feet fold behind and end up inside.',
  },
  petal: [0.0225, 0.0175, 205],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a pajarita, the old paper bird of Spain and France, from one square of paper, one step at a time.',
  picture:
    'A pajarita, a small bird with a pointed beak, tail and foot, folded from plum paper, lies on a stone slab in a garden of raked sand.',
};
