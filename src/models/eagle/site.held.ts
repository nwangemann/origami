import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'birds',
  pageTitle: 'Fold a paper eagle',
  line: 'A gliding wing from China, dark in front and white behind.',
  finish: ['Pinch the middle from below, raise both wings level, and let it go gently.'],
  next: 'none',
  petal: 'none',
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a traditional Chinese eagle, a small gliding wing, from one square of paper in seven steps.',
  picture:
    'A folded eagle, a pointed shape with brown wings in front and a white tail, lies on a stone slab in a garden of raked sand.',
};
