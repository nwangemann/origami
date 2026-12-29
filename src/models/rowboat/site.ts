import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'boats',
  pageTitle: 'Fold a paper rowboat',
  line: 'A little open boat with a turned-down rim, in five easy steps.',
  finish: ['Fold a few in different sizes, for a small harbor.'],
  next: { to: 'forage-cap', why: 'The same sheet, seven by five, makes a low cap.' },
  petal: [-0.06, -0.035, 120],
  prints: { waves: 'none', dots: [0.44, 1.6] },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a little open boat from one sheet of paper, one step at a time, in five easy steps.',
  picture:
    'An open boat folded from green paper with a white rim stands on a stone slab in a garden of raked sand.',
};
