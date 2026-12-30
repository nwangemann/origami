import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'animals',
  pageTitle: 'Fold a paper carp streamer',
  line: 'A carp with a fin and a raised tail, in five folds.',
  finish: ['Draw an eye and some scales, then tape the carp to a stick by its mouth.'],
  next: {
    to: 'fish',
    why: 'Another fish, with two inside reverse folds that push the lower corners in.',
  },
  petal: [-0.0325, -0.025, 140],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a carp streamer from one square of paper, one step at a time. Five simple folds make the back, the fin, the mouth and the tail.',
  picture:
    'A carp folded from red paper, with a fin on its back and its tail raised, lies on a stone slab in a garden of raked sand.',
};
