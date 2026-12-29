import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'buildings',
  pageTitle: 'Fold a paper tent',
  line: 'A small camp tent with its two door flaps turned back.',
  finish: ['It lies flat, so it can go on a card or in a picture of a camp.'],
  next: { to: 'house', why: 'Another building, with a new fold: two squash folds make the roof.' },
  petal: [0.027, -0.03, 210],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a flat paper tent with two open door flaps from one square of paper, one step at a time, with nothing cut.',
  picture:
    'A tent folded from green paper, its white door flaps turned back, lies on a stone slab in a garden of raked sand.',
};
