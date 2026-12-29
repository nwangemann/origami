import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'animals',
  pageTitle: 'Fold a paper cicada',
  line: 'A cicada at rest, its wings folded over its back: in Japan, the sound of high summer.',
  finish: ['Draw an eye on each side of the head, in front of the white band.'],
  next: {
    to: 'helmet',
    why: 'It begins with the cicada’s first two folds, then grows horns, a crest and a brim.',
  },
  petal: [0.0275, -0.0142, 200],
  prints: { waves: 'none', dots: [0.34, 0.38] },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a cicada at rest from one square of paper, one step at a time: a traditional Japanese design, and the sound of high summer.',
  picture: 'A cicada folded from green paper lies on a stone slab in a garden of raked sand.',
};
