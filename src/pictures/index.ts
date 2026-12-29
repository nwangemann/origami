// A picture of each published model, transparent round the paper and its shadow: `<id>.webp` beside
// this file, 216 pixels square, for the page that has no scene; and smaller copies of it in the
// folders `sizes.ts` names, for the menu of models. `npm run shots -- --set=models` makes them all,
// and a build fails when a published model lacks one (scripts/public-check.ts).
//
// They are files the page asks for, never data written into the script: the site's security policy
// lets images come from the site alone and refuses `data:` addresses. The bundler puts a file's
// content in its name, so a browser never shows a picture kept from an earlier release.
//
// Not for modules the build renders in Node (src/ui/firstWords.tsx): only the bundler knows
// `import.meta.glob`.
import type { SmallPicture } from './sizes.ts';

const urls = import.meta.glob<string>('./*.webp', {
  eager: true,
  import: 'default',
  query: '?no-inline',
});

/** The address of a model's picture. */
export const pictureUrl = (id: string): string | undefined => urls[`./${id}.webp`];

const small = import.meta.glob<string>('./*/*.webp', {
  eager: true,
  import: 'default',
  query: '?no-inline',
});

/** The address of the copy of a model's picture that is `side` pixels square. */
export const smallPictureUrl = (id: string, side: SmallPicture): string | undefined =>
  small[`./${side}/${id}.webp`];
