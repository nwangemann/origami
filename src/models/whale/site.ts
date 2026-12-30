import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'animals',
  pageTitle: 'Fold a paper whale',
  line: 'A round-headed whale with a pale mouth and its tail in the air, from a kite.',
  finish: ['Draw an eye on the blue, close behind the white, if you like.'],
  next: { to: 'crow', why: 'The kite once more, then the same reverse fold makes a beak.' },
  petal: [0.0475, 0.005, 150],
  prints: { waves: [0.26, 0.37], dots: [0.39, 0.39] },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a whale with a pale mouth and a raised tail from one square of paper, one step at a time, in eight steps.',
  picture:
    'A whale folded from blue paper, its mouth white and its tail raised, lies on a stone slab in a garden of raked sand.',
};
