import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'buildings',
  pageTitle: 'Fold a Japanese paper house',
  inSentence: 'Japanese house',
  line: 'Two tall doors under a wide roof whose eaves reach out past the walls.',
  finish: ['Open the two doors a little, and draw someone at home inside.'],
  next: {
    to: 'pig',
    why: 'It begins with the same folds, then four corners are squashed and fold down as legs.',
  },
  petal: [0.012, 0.017, 205],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a Japanese house with two doors and a roof with wide eaves from one square of paper, in six short steps.',
  picture:
    'A house with two doors and a wide roof with eaves, folded from dark brown paper, lies on a stone slab in a garden of raked sand.',
};
