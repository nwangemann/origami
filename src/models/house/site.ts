import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'buildings',
  pageTitle: 'Fold a paper house',
  line: 'White walls under a wide colored roof, with room to draw a door and windows.',
  finish: ['Draw a door and some windows on the white walls.'],
  next: { to: 'piano', step: 6, why: 'Keep your house: the piano is folded from it.' },
  petal: [0.0325, 0.055, 210],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a house with white walls and a colored roof from one square of paper, one step at a time, in six short steps.',
  picture:
    'A house folded from brown paper, with white walls, lies on a stone slab in a garden of raked sand.',
};
