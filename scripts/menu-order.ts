// The site's models in the order of its list, for a script or a test: what `menuIds` of
// src/modelSites.ts gives the page, worked out in Node from the same parts.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { published } from '../src/models/index.ts';
import { byMenuOrder } from '../src/models/order.ts';
import { STEPS_FILE } from './steps-file.ts';

export async function menuModels(): Promise<{ id: string; title: string }[]> {
  const steps = JSON.parse(
    readFileSync(join(resolve(import.meta.dirname, '..'), STEPS_FILE), 'utf8'),
  ) as Record<string, number>;
  const rows = await Promise.all(
    published.map(async ({ id, load }) => ({ id, ...(await load()).meta, steps: steps[id] ?? 0 })),
  );
  return rows.toSorted(byMenuOrder).map(({ id, title }) => ({ id, title }));
}
