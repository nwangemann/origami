import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'decorations',
  pageTitle: 'Fold a paper lantern',
  line: 'A flat lantern with a rim above and below.',
  finish: ['Glue a loop of thread behind the top rim and hang it up.'],
  next: {
    to: 'yakko-san',
    step: 10,
    why: 'Keep your lantern: one more square, opened and pressed flat, makes the yakko-san.',
  },
  petal: [0.0125, 0, 205],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a flat paper lantern with a rim at the top and bottom from one square of paper, in ten steps.',
  picture:
    'A flat lantern folded from yellow paper, with a rim at the top and bottom, lies on a stone slab in a garden of raked sand.',
};
