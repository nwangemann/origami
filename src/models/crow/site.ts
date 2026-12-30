import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'birds',
  pageTitle: 'Fold a paper crow',
  line: 'A dark bird with its beak turned down, from a slim diamond folded in half.',
  finish: ['Open the bottom edges a little, and try standing it up.'],
  next: {
    to: 'swan',
    why: 'The kite again, then two outside reverse folds make the neck and the head.',
  },
  petal: [0.0225, 0.0275, 215],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a crow with its beak turned down from one square of paper, one step at a time. One small reverse fold makes the beak.',
  picture:
    'A crow folded from dark slate-blue paper lies on a stone slab in a garden of raked sand.',
};
