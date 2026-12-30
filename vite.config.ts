import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { aboutModels } from './scripts/about-models.ts';
import { credits } from './scripts/credits.ts';
import { bakedNames, bakedVersions } from './scripts/baked-versions.ts';
import { labFiles } from './scripts/lab-files.ts';
import { notices } from './scripts/notices.ts';
import { offline } from './scripts/offline.ts';
import { pageHead } from './scripts/page-head.ts';
import { pageShell, siteName } from './scripts/page-shell.ts';
import { publicCheck } from './scripts/public-check.ts';
import { shellCheck } from './scripts/shell-check.ts';

/** The folder the site is served from: `/` or, on a host that gives it one, `/name/`. */
const base = process.env.SITE_BASE ?? '/';
if (!/^\/([^/?#\s]+\/)*$/.test(base)) {
  throw new Error(`SITE_BASE must start and end with "/", as in /origami/: got "${base}"`);
}

/** The start of each baked file's hash: a build puts it in the file's name (src/state/bakedUrls.ts). */
const versions = bakedVersions(fileURLToPath(new URL('./public', import.meta.url)));

export default defineConfig(({ command }) => ({
  base,
  define: { BAKED_FILE_VERSIONS: JSON.stringify(command === 'build' ? versions : {}) },
  plugins: [
    react(),
    bakedNames(versions),
    shellCheck(),
    siteName(),
    pageHead(),
    pageShell(),
    labFiles(),
    publicCheck(),
    credits(),
    aboutModels(),
    notices(),
    offline(),
  ],
  build: {
    // three.js is one chunk that no first page waits for (scripts/shell-check.ts).
    chunkSizeWarningLimit: 1000,
    rolldownOptions: {
      // A model's facts are in the app from its start (src/modelSites.ts), and the catalog, which
      // Node reads too, still loads them beside its script: that they get no chunk is meant.
      checks: { ineffectiveDynamicImport: false },
      output: {
        // The chunk that holds three.js would be named after a file of React Three Fiber.
        chunkFileNames: ({ moduleIds }) =>
          moduleIds.some((id) => id.includes('/node_modules/three/build/'))
            ? 'assets/three-[hash].js'
            : 'assets/[name]-[hash].js',
      },
    },
  },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
}));
