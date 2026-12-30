import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'buildings',
  pageTitle: 'Fold a paper lighthouse bookmark',
  line: 'A white tower under a red lamp room, from a long strip.',
  finish: ['Slip the tower between two pages and leave the red head showing.'],
  next: 'none',
  petal: 'none',
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a lighthouse bookmark from one long strip of paper, one step at a time, in ten steps.',
  picture:
    'A bookmark shaped like a lighthouse, a slim white tower with a red head, lies on a stone slab in a garden of raked sand.',
};
