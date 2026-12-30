import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'play',
  pageTitle: 'Fold a paper fortune teller',
  line: 'Four pockets on four points. On its points it is a small dish; on four fingers, a game.',
  finish: [
    'To write in it, press it flat. Number the eight triangles and put a fortune under each: yes, no, ask again.',
    'To play, turn the points up and slip both thumbs and index fingers into the pockets from below.',
  ],
  next: {
    to: 'lantern',
    step: 5,
    why: 'Press yours flat again: it is the lantern’s first five steps.',
  },
  petal: [-0.0384, -0.0184, 120],
  prints: { waves: [0.17, 0.9], dots: [0.23, 1] },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a fortune teller from one square of paper, one step at a time, then number it, write the fortunes and play.',
  picture:
    'A fortune teller folded from purple paper stands on a stone slab in a garden of raked sand.',
};
