import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'play',
  pageTitle: 'Fold a paper pinwheel',
  line: 'All four edges come to the middle at once, and four points turn like a wheel.',
  finish: [
    'Pin it loosely to a stick, open the points a little, and see whether a breath turns it.',
  ],
  next: {
    to: 'pajarita',
    why: 'It begins with the same eight steps, then folds in half into a little bird.',
  },
  petal: [0.03, -0.0175, 210],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a pinwheel with four points from one square of paper, one step at a time, without a cut.',
  picture:
    'A pinwheel with four points, folded from teal paper, lies on a stone slab in a garden of raked sand.',
};
