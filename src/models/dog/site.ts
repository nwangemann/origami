import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'animals',
  pageTitle: 'Fold a paper dog’s face',
  line: 'Two floppy ears and a white muzzle; the eyes are yours to draw.',
  finish: ['Draw two eyes and a nose on yours.'],
  next: { to: 'rabbit', why: 'Another face, with two long ears made from the ends of one strip.' },
  petal: [0.045, 0.028, 210],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a dog’s face with two floppy ears from one square of paper, one step at a time. The eyes and the nose are yours to draw.',
  picture: 'A dog’s face folded from brown paper lies on a stone slab in a garden of raked sand.',
};
