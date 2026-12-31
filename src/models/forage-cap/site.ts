import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'wear',
  pageTitle: 'Fold a paper forage cap',
  line: 'A low, flat cap with a wide band.',
  finish: [
    'Fold a bigger one from a sheet of newspaper, open it from below, and see whether it fits.',
  ],
  next: { to: 'paper-hat', why: 'The same sheet again, for a hat that opens and stands up.' },
  petal: [0.0275, 0.0125, 200],
  prints: { waves: 'none', dots: [0.24, 0.25] },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a forage cap with a wide band from one oblong sheet of paper, one step at a time, in eight steps.',
  picture:
    'A low cap folded from khaki paper, with a wide white band, lies on a stone slab in a garden of raked sand.',
};
