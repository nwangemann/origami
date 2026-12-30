// The table a build makes of its baked files (vite.config.ts, scripts/baked-versions.ts).
import type { BakedVersions } from './bakedUrls.ts';

declare const BAKED_FILE_VERSIONS: BakedVersions | undefined;

/** Empty wherever no build put the table in: the development server, and Node. */
export const BAKED_VERSIONS: BakedVersions =
  typeof BAKED_FILE_VERSIONS === 'undefined' ? {} : BAKED_FILE_VERSIONS;
