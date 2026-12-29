import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'use',
  pageTitle: 'Fold a paper holder with photo corners',
  inSentence: 'photo holder',
  line: 'A small mount with four pockets, to hold a photo by its corners.',
  finish: ['Try a small photo or a card in it, one corner in each pocket.'],
  next: {
    to: 'framed-cross',
    why: 'More simple folds that show both sides of the paper: a white cross in a colored frame.',
  },
  petal: [0.0175, 0.005, 205],
  prints: { waves: 'none', dots: [0.52, 1.2] },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a holder with four photo corners from one square of paper, one step at a time, in six steps.',
  picture:
    'A low rectangle of blue and white paper with a blue pocket at each corner lies on a stone slab in a garden of raked sand.',
};
