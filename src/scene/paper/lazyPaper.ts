import { lazy } from 'react';
import { askTwice } from '../../askTwice.ts';

export const loadPaperMesh = () => askTwice(() => import('./PaperMesh.tsx'));

/**
 * Lazy although it always shows: a scene waits for it a moment before it mounts, which parts the
 * garden's start-up work from the paper's. Mounted together they hold the page in one stretch.
 */
export const PaperMesh = lazy(() => loadPaperMesh().then((m) => ({ default: m.PaperMesh })));
