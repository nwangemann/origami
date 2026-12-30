import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'buildings',
  pageTitle: 'Fold paper stairs',
  line: 'A flight of four steps that opens out of a flat stack.',
  finish: [
    'Fold the back down over the steps and they lie flat again.',
    'To keep them open, paste the lowest step to the floor.',
  ],
  plural: true,
  next: { to: 'piano', why: 'Another that lies flat until its last step stands it up.' },
  petal: [-0.105, 0.03, 150, 0.9],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a small flight of stairs from a sheet twice as long as it is wide, one step at a time, with nothing cut.',
  picture:
    'A flight of stairs folded from tan paper, with a white floor and a tall back, stands on a stone slab in a garden of raked sand.',
};
