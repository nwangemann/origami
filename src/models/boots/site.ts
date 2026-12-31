import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'wear',
  pageTitle: 'Fold a pair of paper boots',
  line: 'Two short boots that stand up heel to heel, their toes apart.',
  finish: ['Draw laces or buckles on them, and set them at a doll’s house door.'],
  next: {
    to: 'yakko-san',
    why: 'The same eight steps to begin with, then three squares opened, for a servant in a wide coat.',
  },
  petal: 'none',
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a pair of short boots that stand on their own soles from one square of paper, one step at a time, in twelve steps.',
  picture:
    'A pair of short boots folded from brown paper stands heel to heel, toes apart, on a stone slab in a garden of raked sand.',
};
