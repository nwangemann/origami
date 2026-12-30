import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'use',
  pageTitle: 'Fold a paper envelope',
  line: 'Four corners folded in to the center, around a small note.',
  finish: ['Slip in a small note, close the flap, and hold the four points down with a sticker.'],
  next: {
    to: 'fortune-teller',
    step: 4,
    why: 'Close yours again: it is the fortune teller’s first four steps.',
  },
  petal: [0.03, 0.035, 205],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a small square envelope from one sheet of paper, one step at a time, in seven easy steps.',
  picture:
    'A square envelope folded from pink paper, its flap standing open to show the white inside, lies on a stone slab in a garden of raked sand.',
};
