import { useMemo, useRef, useState, type MouseEvent } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { PAPER_NOW } from '../design/pages.ts';
import type { Model } from '../engine/types.ts';
import { drawAfter } from '../print/flatDrawing.ts';
import { paperOf, usePaperWanted } from '../state/paperColor.ts';
import './paperNow.css';

/** The paper as step `k` (1-based) leaves it, drawn by this site's own code from the model's numbers. */
function Paper({ model, k }: { model: Model; k: number }) {
  const chosen = usePaperWanted();
  const svg = useMemo(
    () => drawAfter(model, k - 1, paperOf(model.meta, chosen))?.svg ?? '',
    [model, k, chosen],
  );
  return <div className="paper-now-drawing" dangerouslySetInnerHTML={{ __html: svg }} />;
}

/**
 * "Check your paper": the way in, among a step's helpers, and the sheet with the drawing, to hold
 * the paper in the hand against. The tutorial waits under it as it was. `crowded`: other helpers
 * stand beside it, and a phone held sideways has room for its short words only.
 */
export function PaperNow({ model, k, crowded }: { model: Model; k: number; crowded: boolean }) {
  // The drawing is made at the first press, not with every step.
  const [open, setOpen] = useState(false);
  const way = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const show = (): void => {
    flushSync(() => setOpen(true));
    // Safari gives a pressed button no focus, and a closed dialog gives it back where it was.
    way.current?.focus({ preventScroll: true });
    dialog.current?.showModal();
  };
  const close = (): void => dialog.current?.close();
  return (
    <>
      <button
        ref={way}
        type="button"
        className="tutorial-helper"
        aria-haspopup="dialog"
        aria-label={crowded ? PAPER_NOW.way : undefined}
        onClick={show}
      >
        {crowded ? (
          <>
            <span className="paper-way-full">{PAPER_NOW.way}</span>
            <span className="paper-way-short">{PAPER_NOW.wayShort}</span>
          </>
        ) : (
          PAPER_NOW.way
        )}
      </button>
      {/* Outside the card, whose keys, swipes and styles are not the sheet's. */}
      {createPortal(
        <dialog
          ref={dialog}
          className="paper-now"
          aria-labelledby="paper-now-title"
          aria-describedby="paper-now-seen"
          onClose={() => setOpen(false)}
          // Its own box is covered by what it holds: a press that reaches it is on the backdrop.
          onClick={(e: MouseEvent<HTMLDialogElement>) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          {open ? (
            <div className="paper-now-sheet">
              <div className="paper-now-head">
                <h2 id="paper-now-title">{PAPER_NOW.title(k)}</h2>
                <button type="button" className="ctl-quiet" onClick={close}>
                  {PAPER_NOW.close}
                </button>
              </div>
              <Paper model={model} k={k} />
              <p id="paper-now-seen">{PAPER_NOW.seen}</p>
            </div>
          ) : null}
        </dialog>,
        document.body,
      )}
    </>
  );
}
