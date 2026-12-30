import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'use',
  pageTitle: 'Fold a paper wallet',
  line: 'A small wallet with a pointed flap.',
  finish: [
    'Fold the point down over the front as a flap, and see whether a stamp or a ticket fits inside.',
  ],
  next: { to: 'forage-cap', why: 'A low cap from a longer sheet, with a band in the other color.' },
  petal: [0.02, -0.0125, 205],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a small wallet with a pointed flap from one sheet of paper, one step at a time, in ten steps.',
  picture: 'A small wallet folded from brown paper lies on a stone slab in a garden of raked sand.',
};
