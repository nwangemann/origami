import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'decorations',
  pageTitle: 'Fold a paper framed cross',
  line: 'A white cross inside a colored frame, from corners folded in, out and in.',
  finish: ['Fold several in different colors, and lay them edge to edge as tiles.'],
  next: {
    to: 'fortune-teller',
    why: 'Simple folds again, and at the end four pockets open for your fingers.',
  },
  petal: [0.025, -0.005, 215],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a white cross in a colored frame from one square of paper, one step at a time, in ten easy steps.',
  picture:
    'A square folded from plum paper, with a white cross inside its frame, lies on a stone slab in a garden of raked sand.',
};
