/**
 * The site's files whose names stay the same from build to build: the mark, the icons made from it
 * and the manifest (scripts/mark.ts). The worker keeps them as it keeps the page (worker.ts).
 */
export const NAMED_FILES = [
  'mark.svg',
  'favicon.svg',
  'favicon-32.png',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'manifest.webmanifest',
] as const;
