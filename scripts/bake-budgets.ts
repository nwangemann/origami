// The largest a model's baked files may be, gzipped, in KB. The bake writes no verdict while a file
// is over, and `npm run bake:check` holds the committed files to them, so a budget can be changed
// without baking again.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import type { BakedKind } from './verdict.ts';

export const BUDGET_KB: Record<BakedKind, number> = {
  motions: 250,
  openness: 250,
  framing: 16,
  /** One second of a slow phone's network (1.6 Mbit/s). The crane, the finest mesh, takes 171. */
  finished: 200,
  bloom: 80,
};

/** A file's size as a host sends it, in KB. */
export const gzipKb = (path: string): number => gzipSync(readFileSync(path)).length / 1024;
