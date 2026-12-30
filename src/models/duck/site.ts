import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'birds',
  pageTitle: 'Fold a paper duck',
  line: 'A swimming duck: the pajarita with its feet folded away inside.',
  finish: ['Turn it over, and the duck swims the other way.'],
  next: 'none',
  petal: [0.0225, 0.0175, 200],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a swimming duck, an old European design, from one square of paper, one step at a time.',
  picture:
    'A duck with a pointed beak and tail, folded from ochre paper, lies on a stone slab in a garden of raked sand.',
};
