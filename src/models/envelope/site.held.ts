import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'use',
  pageTitle: 'Fold a paper envelope',
  line: 'Four corners folded in to the center, around a small note.',
  finish: ['Hold the four points down with a sticker, and write a name on the other side.'],
  next: 'none',
  petal: 'none',
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a small square envelope from one sheet of paper, one step at a time, in six easy folds.',
  picture:
    'A square envelope folded from pink paper lies on a stone slab in a garden of raked sand.',
};
