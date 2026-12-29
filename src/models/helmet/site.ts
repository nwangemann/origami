import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'wear',
  pageTitle: 'Fold a paper samurai helmet',
  line: 'A samurai’s helmet, kabuto, folded in Japan for Children’s Day in May.',
  finish: ['To make one to wear, fold it again from a large square of newspaper.'],
  next: { to: 'soldiers-cap', why: 'Another hat, from a new start: the waterbomb base.' },
  petal: [-0.0204, -0.0095, 120],
  prints: { waves: [0.18, 0.42], dots: [0.35, 1.1] },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a samurai’s helmet, kabuto, from one square of paper, one step at a time. A large square of newspaper makes one to wear.',
  picture:
    'A samurai’s helmet folded from gold paper stands on a stone slab in a garden of raked sand.',
};
