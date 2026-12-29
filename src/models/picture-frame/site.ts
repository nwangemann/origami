import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'use',
  pageTitle: 'Fold a paper picture frame',
  line: 'A narrow raised border with colored corners, to go around a small drawing.',
  finish: ['Trim a small drawing to fit, and try tucking its edges under the border.'],
  next: { to: 'wallet', why: 'Another thing to use, from a longer sheet: three by two.' },
  petal: [-0.03, 0.01, 150],
  prints: { waves: [0.29, 0.75], dots: [0.64, 0.64] },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a picture frame with colored corners from one sheet of paper, one step at a time, with simple folds only.',
  picture:
    'A white picture frame with violet corners, folded from paper, lies on a stone slab in a garden of raked sand.',
};
