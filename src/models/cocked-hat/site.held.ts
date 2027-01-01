import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'use',
  pageTitle: 'Fold a cocked-hat note',
  line: 'A note folded into a triangle, its point held in a small pocket at the top.',
  finish: [
    'Turn it over and write a name on the plain side. It stays shut without glue or a seal.',
  ],
  next: {
    to: 'letter',
    why: 'A page folded into a square packet, held shut by two points and a hem.',
  },
  petal: 'none',
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a note into a triangle that holds itself shut, one step at a time, as notes were sent in the nineteenth century.',
  picture:
    'A note folded into a pink paper triangle, its point tucked into a small pocket at the top, lies on a stone slab in a garden of raked sand.',
};
