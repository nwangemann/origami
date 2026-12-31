import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'animals',
  pageTitle: 'Fold a paper fish',
  line: 'A small diamond-shaped fish with a wide tail, folded flat.',
  finish: ['Draw an eye near the nose, and fold a few more for a school of fish.'],
  next: { to: 'crow', why: 'One more inside reverse fold, this time for a beak.' },
  petal: [-0.0275, -0.0225, 150],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a flat little fish with a wide tail from one square of paper, one step at a time, with two corners pushed in between the layers.',
  picture: 'A fish folded from green paper lies on a stone slab in a garden of raked sand.',
};
