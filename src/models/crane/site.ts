import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'birds',
  pageTitle: 'Fold a paper crane',
  line: 'The crane, orizuru: in Japan a folded crane stands for long life and good fortune.',
  finish: ['Keep it, or give it to someone: in Japan it stands for long life and good fortune.'],
  next: 'none',
  petal: [-0.002, 0.0125, 147, 0.7],
  prints: { waves: [0.34, 1.1], dots: [0.65, 1.6] },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a crane, orizuru, from one square of paper, one step at a time. In Japan it stands for long life and good fortune.',
  picture: 'A crane folded from indigo paper stands on a stone slab in a garden of raked sand.',
};
