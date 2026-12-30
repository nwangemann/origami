import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'boats',
  pageTitle: 'Fold a paper boat',
  line: 'The boat children fold from a paper hat, with its sail between the two sides.',
  finish: [
    'Start from a full sheet of newspaper, and the hat along the way is big enough to wear.',
  ],
  next: 'none',
  petal: [-0.077, -0.0035, 120],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold the classic paper boat, one step at a time. It begins as the paper hat and ends with one pull that opens the boat.',
  picture:
    'A white paper boat with a rust-red sail stands on a stone slab in a garden of raked sand.',
};
