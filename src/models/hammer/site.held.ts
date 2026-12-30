import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'figures',
  pageTitle: 'Fold a paper hammer',
  line: 'A long handle and a square head, from a sheet two by one.',
  finish: ['Hold it by the long handle, with the head pointing down.'],
  next: 'none',
  petal: 'none',
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a simple hammer from one sheet of paper twice as long as it is wide, one step at a time, in five steps.',
  picture: 'A hammer folded from blue-gray paper lies on a stone slab in a garden of raked sand.',
};
