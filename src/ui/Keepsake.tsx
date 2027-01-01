import { useMemo, type CSSProperties } from 'react';
import { KEEPSAKE } from '../design/pages.ts';
import type { Model } from '../engine/types.ts';
import { pathOf, sheetPattern } from '../print/sheetPattern.ts';

/**
 * A model's sheet, unfolded, with every crease: a small drawing, its longer side the place's
 * `--side`. A picture beside words that say what it is, so a screen reader passes it by.
 */
export function SheetLines({ model }: { model: Model }) {
  const sheet = useMemo(() => {
    const { width, height, creases, edge } = sheetPattern(model);
    const { grid } = KEEPSAKE;
    return {
      box: `0 0 ${width * grid} ${height * grid}`,
      size: { '--sheet-w': width, '--sheet-h': height } as CSSProperties,
      creases: pathOf(creases, grid),
      edge: pathOf(edge, grid),
    };
  }, [model]);
  return (
    <svg className="sheet-lines" viewBox={sheet.box} style={sheet.size} aria-hidden="true">
      <path className="sheet-lines-edge" d={sheet.edge} />
      <path d={sheet.creases} />
    </svg>
  );
}

/**
 * The finished model's own sheet on its card: every crease the visitor made, as a thing to keep,
 * with one line saying what it is. It is whole, and it leads nowhere.
 */
export function Keepsake({ model }: { model: Model }) {
  return (
    <figure className="keepsake">
      <SheetLines model={model} />
      <figcaption>{KEEPSAKE.words}</figcaption>
    </figure>
  );
}
