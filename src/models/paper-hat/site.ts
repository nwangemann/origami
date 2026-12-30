import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'wear',
  pageTitle: 'Fold a paper hat',
  line: 'The hat of children’s games. A full sheet of newspaper makes one to wear.',
  finish: ['To make one to wear, fold it again from a full sheet of newspaper.'],
  next: {
    to: 'paper-boat',
    step: 8,
    why: 'Press your hat flat again: the boat is folded from it.',
  },
  petal: [-0.047, 0.023, 120],
  prints: { waves: [0.21, 0.46], dots: [0.3, 0.9] },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold the hat of children’s games, one step at a time. A full sheet of newspaper makes one to wear.',
  picture:
    'A hat folded from green paper with a white brim stands on a stone slab in a garden of raked sand.',
};
