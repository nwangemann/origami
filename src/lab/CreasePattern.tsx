import { useMemo } from 'react';
import { movingFacets } from '../engine/motion/focus.ts';
import type { Model } from '../engine/types.ts';
import { LAB_COLORS } from './numbers.ts';
import { useFocus } from './useFocus.ts';

const MARGIN = 0.06;

const points = (poly: readonly (readonly [number, number])[]): string =>
  poly.map((q) => `${q[0]},${q[1]}`).join(' ');

const angleColor = (deg: number): string =>
  deg > 0.5 ? LAB_COLORS.valley : deg < -0.5 ? LAB_COLORS.mountain : LAB_COLORS.flat;

/**
 * The crease pattern: the sheet in paper space as it stands at the playhead.
 * Creases show as the state nearest the playhead has them (valley blue, mountain red, flat gray,
 * angles as the front sees them); creases not yet folded are faint dashes; the facets that move
 * in the current phase are shaded.
 */
export function CreasePattern({ model }: { model: Model }) {
  const { focus, atSheet } = useFocus(model);
  const box = useMemo(() => {
    const us = model.sheet.map((q) => q[0]);
    const vs = model.sheet.map((q) => q[1]);
    const [u0, u1] = [Math.min(...us), Math.max(...us)];
    const [v0, v1] = [Math.min(...vs), Math.max(...vs)];
    return `${u0 - MARGIN} ${-v1 - MARGIN} ${u1 - u0 + 2 * MARGIN} ${v1 - v0 + 2 * MARGIN}`;
  }, [model]);
  const moving = focus ? movingFacets(focus.phaseRef) : new Set<number>();
  return (
    <figure className="lab-pattern">
      <svg viewBox={box} role="img" aria-label="Crease pattern">
        <g transform="scale(1,-1)">
          {model.finalLeaves.map((id) => (
            <polygon
              key={id}
              points={points(model.facets[id]!.poly)}
              className={moving.has(id) ? 'lab-pattern-moving' : 'lab-pattern-facet'}
              data-moving={moving.has(id) ? '' : undefined}
            />
          ))}
          <polygon points={points(model.sheet)} className="lab-pattern-sheet" />
          {model.creases.map((c) => {
            if (c.firstCreasedStep === null) return null;
            const done = !atSheet && focus !== null && c.firstCreasedStep <= focus.step;
            const color = done ? angleColor(focus.nearest.angle.get(c.id) ?? 0) : LAB_COLORS.flat;
            return (
              <line
                key={c.id}
                x1={c.a[0]}
                y1={c.a[1]}
                x2={c.b[0]}
                y2={c.b[1]}
                stroke={color}
                className={done ? 'lab-pattern-crease' : 'lab-pattern-crease lab-pattern-todo'}
              />
            );
          })}
        </g>
      </svg>
      <figcaption>
        <span className="lab-key" style={{ color: LAB_COLORS.valley }}>
          valley
        </span>{' '}
        <span className="lab-key" style={{ color: LAB_COLORS.mountain }}>
          mountain
        </span>{' '}
        <span className="lab-key" style={{ color: LAB_COLORS.flat }}>
          flat
        </span>{' '}
        <span className="lab-key">shaded: moving</span>
      </figcaption>
    </figure>
  );
}
