import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'animals',
  pageTitle: 'Fold a paper butterfly',
  line: 'Four pointed wings, half open, from a base that folds in all at once.',
  finish: ['Set it on a wrapped gift, or on a shelf by the window.'],
  next: 'none',
  petal: 'none',
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a butterfly with half-open wings from one square of paper, one step at a time, in ten steps.',
  picture:
    'A butterfly folded from green paper, its wings half open, rests on a stone slab in a garden of raked sand.',
};
