import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'animals',
  pageTitle: 'Fold a paper rabbit’s head',
  line: 'Two upright ears and a pointed chin; the face is yours to draw.',
  finish: ['Draw two eyes, a nose and whiskers on yours.'],
  next: { to: 'cicada', why: 'Nine simple folds, and a white band shows behind the head.' },
  petal: [0.0125, -0.06, 200],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a rabbit’s head with two upright ears from one square of paper, one step at a time. The face is yours to draw.',
  picture: 'A rabbit’s head folded from blue paper lies on a stone slab in a garden of raked sand.',
};
