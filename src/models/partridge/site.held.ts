import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'birds',
  pageTitle: 'Fold a paper partridge',
  line: 'A brown bird with a long low tail and a raised head, from a slim diamond.',
  finish: ['Draw an eye on each side of the head.'],
  next: 'none',
  petal: 'none',
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a partridge with a long low tail from one square of paper, one step at a time. Two outside reverse folds make its neck and head.',
  picture: 'A partridge folded from brown paper lies on a stone slab in a garden of raked sand.',
};
