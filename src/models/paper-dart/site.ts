import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'play',
  pageTitle: 'Fold a paper dart',
  line: 'The classic paper plane, long and narrow.',
  finish: ['Hold it by the body, under the wings, and see how far a gentle throw takes it.'],
  next: { to: 'rowboat', why: 'Another from a longer sheet: it stands up and opens at the end.' },
  petal: [-0.022, 0.045, 150, 0.8],
  prints: { waves: 'none', dots: [0.28, 0.3] },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold the classic paper dart from one sheet of A4 or letter paper, one step at a time, in nine steps.',
  picture:
    'A long, narrow dart folded from blue paper, its wings level over a white body, stands on a stone slab in a garden of raked sand.',
};
