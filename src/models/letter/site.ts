import type { ModelSite, SiteHead } from '../site.ts';
import meta from './meta.ts';

const site: ModelSite = {
  meta,
  kind: 'use',
  pageTitle: 'Fold a letter that closes itself',
  line: 'A page folded into a square packet, its two points tucked into the third.',
  finish: ['Turn it over and write the address on the back. It needs no envelope and no glue.'],
  next: { to: 'envelope', why: 'The other way to send a note: a sheet folded around it.' },
  petal: [0.035, 0.03, 205],
  prints: { waves: 'none', dots: 'none' },
};

export default site;

export const head: SiteHead = {
  description:
    'Fold a letter into a square packet that holds itself shut, one step at a time, as letters were sent before envelopes.',
  picture:
    'A letter folded into a square packet from buff paper, two of its points tucked under the third, lies on a stone slab in a garden of raked sand.',
};
