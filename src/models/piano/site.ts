import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'figures',
  pageTitle: 'Fold a paper piano',
  line: 'An upright piano that stands by itself. It begins as a house.',
  finish: ['Lower the keyboard toward you, and draw the keys on it.'],
  next: {
    to: 'fox-mask',
    why: 'It starts from the house once more, then an ear rises from each wall.',
  },
  petal: [-0.048, 0.085, 120],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a small upright piano that stands by itself, from one square of paper, one step at a time.',
  picture:
    'An upright piano folded from brown paper, white inside, stands on a stone slab in a garden of raked sand.',
};
