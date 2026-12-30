import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'birds',
  pageTitle: 'Fold a paper swan',
  line: 'A swan at rest on still water, its long neck raised as high as you like.',
  finish: ['Draw an eye on each side of the head.'],
  next: {
    to: 'crane',
    why: 'The reverse folds you know make its neck and tail. Take your time over its 23 steps.',
  },
  petal: [-0.0151, -0.0181, 215],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a swan at rest on still water from one square of paper, one step at a time, its long neck raised as high as you like.',
  picture: 'A swan folded from white paper lies on a stone slab in a garden of raked sand.',
};
