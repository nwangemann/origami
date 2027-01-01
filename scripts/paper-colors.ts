// The papers a visitor may choose (`PAPER_COLOR.offered` in src/design/pages.ts), held to the range
// the published models' own colors span: each offered paper stands against washi with a contrast
// no lower than the palest published color's and no higher than the darkest's. Within that range
// creases, flap edges and the washi side are known to read; a paper outside it is not offered.
// Run by scripts/validate-models.ts.
import { contrast } from '../src/design/contrast.ts';
import { PAPER_COLOR } from '../src/design/pages.ts';
import { kami, palette } from '../src/design/tokens.ts';
import type { Model } from '../src/engine/types.ts';
import { published } from '../src/models/index.ts';

/** Every fault in the papers offered, one line each; `compiled` holds each model by id. */
export function paperColorFaults(compiled: ReadonlyMap<string, Model>): string[] {
  const own: number[] = [];
  for (const { id } of published) {
    const meta = compiled.get(id)?.meta;
    if (!meta) continue;
    for (const color of [meta.colorFront, meta.colorBack]) {
      if (color !== palette.washi) own.push(contrast(color, palette.washi));
    }
  }
  if (own.length === 0) return [];
  const [low, high] = [Math.min(...own), Math.max(...own)];
  const faults: string[] = [];
  for (const name of Object.keys(PAPER_COLOR.offered) as (keyof typeof PAPER_COLOR.offered)[]) {
    const c = contrast(kami[name], palette.washi);
    if (c < low || c > high) {
      faults.push(
        `'${name}' (${kami[name]}) stands ${c.toFixed(2)} to 1 against washi, outside the ` +
          `${low.toFixed(2)} to ${high.toFixed(2)} of the published models' own colors`,
      );
    }
  }
  return faults;
}
