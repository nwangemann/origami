import type { CSSProperties } from 'react';
import shape from '../design/mark.json';
import type { MarkShape } from '../design/mark.ts';
import { indigo } from '../design/tokens.ts';

const { box, sheet, edge, crease, creases, panels } = shape as MarkShape;

/**
 * A line's width on the screen: its share of the mark's side, and never under its held weight, so
 * a small mark keeps its creases in sight (`markWeights` in src/design/mark.ts says the same for a
 * drawing of one size).
 */
const held = (units: number, least: string): CSSProperties => ({
  strokeWidth: `max(var(${least}), var(--side) * ${units / box})`,
});

/**
 * The site's mark, whole: the sheet, every crease of the crane and the folded crane over them. It
 * is `px` a side, or as wide as the place says with `--mark-side`. A picture beside the site's
 * name, so a screen reader passes it by.
 */
export function Mark({ px }: { px?: number }) {
  return (
    <svg
      className="mark"
      viewBox={`0 0 ${box} ${box}`}
      aria-hidden="true"
      style={px ? ({ '--mark-px': `${px}px` } as CSSProperties) : undefined}
    >
      <rect
        className="mark-line"
        x={sheet.at}
        y={sheet.at}
        width={sheet.side}
        height={sheet.side}
        style={held(edge, '--mark-edge-held')}
      />
      <path className="mark-line" d={creases} style={held(crease, '--mark-crease-held')} />
      {panels.map((panel) => (
        <polygon key={panel.points} points={panel.points} fill={indigo[panel.tone]} />
      ))}
    </svg>
  );
}
