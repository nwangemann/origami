import { setAltAngle, setXray, useHelperToggles } from '../state/helpers.ts';
import { stepThrough, usePlayer, watchSlowly } from '../state/player.ts';
import { Link } from 'wouter';
import { SQUARE_WORDS } from '../design/pages.ts';
import type { Model } from '../engine/types.ts';
import { ROUTES } from '../routes.ts';
import { PaperNow } from './PaperNow.tsx';
import { offersAny, type OfferedHelpers } from './stepHelpers.ts';

/**
 * The helpers a step's band offers, as buttons above the card's row: "Watch slowly" and "Step
 * through" are actions; "X-ray" and "Other angle" are switches that stay on while the steps
 * shown offer them, and show it with a ring that fills. "Check your paper" opens a drawing of the
 * paper as step `k` leaves it. A calm step has that one alone. The first step of a
 * model folded from a square also leads to how to make one from printer paper.
 */
export function HelperControls({
  offered,
  model,
  k,
}: {
  offered: OfferedHelpers;
  model: Model;
  k: number;
}) {
  const xray = useHelperToggles((s) => s.xray);
  const alt = useHelperToggles((s) => s.alt);
  const throughNext = usePlayer((s) => s.throughNext);
  const { watchSlowly: slow, xray: canXray, altAngle, parts } = offered;
  if (!offersAny(offered)) return null;
  return (
    <div className="tutorial-helpers" role="group" aria-label="Helpers">
      {slow ? (
        <button
          type="button"
          className="tutorial-helper"
          aria-keyshortcuts="S"
          // Beside "Step through" the row is full on a narrow phone: the short word shows there,
          // and the name stays whole for a screen reader and for speech ("slowly" is part of it).
          aria-label={parts > 0 ? 'Watch slowly' : undefined}
          onClick={watchSlowly}
        >
          {parts > 0 ? (
            <>
              <span className="helper-full">Watch slowly</span>
              <span className="helper-short">Slowly</span>
            </>
          ) : (
            'Watch slowly'
          )}
        </button>
      ) : null}
      {parts > 0 ? (
        <button type="button" className="tutorial-helper helper-late" onClick={stepThrough}>
          {throughNext > 0 ? `Next part (${throughNext} of ${parts})` : 'Step through'}
        </button>
      ) : null}
      {canXray ? (
        <button
          type="button"
          className="tutorial-helper"
          aria-pressed={xray}
          aria-keyshortcuts="X"
          onClick={() => setXray(!xray)}
        >
          X-ray
        </button>
      ) : null}
      {altAngle ? (
        <button
          type="button"
          className="tutorial-helper helper-late"
          aria-pressed={alt}
          onClick={() => setAltAngle(!alt)}
        >
          Other angle
        </button>
      ) : null}
      {offered.paper ? <PaperNow model={model} k={k} crowded={altAngle} /> : null}
      {k === 1 && model.meta.paper.shape === 'square' ? (
        <Link href={ROUTES.square} className="tutorial-helper">
          {SQUARE_WORDS.way}
        </Link>
      ) : null}
    </div>
  );
}
