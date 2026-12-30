import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'use',
  pageTitle: 'Fold a paper box with handles',
  line: 'An open box that is pulled up from a flat strip, with a handle at each end.',
  finish: [
    'Fill it with nuts, buttons or paper clips.',
    'To put it away, press the two sides in to the middle: it folds flat again.',
  ],
  next: { to: 'wallet', why: 'The same shape of sheet, folded into something flat to carry.' },
  petal: [-0.105, 0.03, 150, 0.9],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold an open box with two handles from one sheet of paper, one step at a time, with no cuts and no glue.',
  picture:
    'An open box folded from green paper, white inside and with a handle at each end, stands on a stone slab in a garden of raked sand.',
};
