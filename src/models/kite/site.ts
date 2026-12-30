import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'play',
  pageTitle: 'Fold a paper kite',
  line: 'A crease and two folds: a good first thing to make.',
  finish: ['Tape a ribbon to the bottom point, for a tail.'],
  next: { to: 'sailboat', step: 3, why: 'Keep your kite: it is the sailboat’s first three steps.' },
  petal: [0.0175, -0.045, 205],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a kite from one square of paper, one step at a time. A crease and two folds make a good first model.',
  picture:
    'A kite folded from orange paper with a white top lies on a stone slab in a garden of raked sand.',
};
