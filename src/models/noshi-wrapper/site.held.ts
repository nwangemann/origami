import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'decorations',
  pageTitle: 'Fold a paper noshi wrapper',
  line: 'A small closed packet with a band across the front, from an A4-shaped sheet.',
  finish: ['To wrap a small flat gift, lay it on the triangle before you fold the band up.'],
  next: 'none',
  petal: 'none',
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a small Japanese paper packet from one oblong sheet, one step at a time, in eight easy folds.',
  picture:
    'A small oblong packet folded from rose-red paper, a band across its front, lies on a stone slab in a garden of raked sand.',
};
