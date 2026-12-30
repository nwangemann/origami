import { useCallback, useEffect, useRef } from 'react';
import { goTo, usePlayer } from '../state/player.ts';
import { Sign } from './Sign.tsx';
import { SIGNS } from './signs.ts';

/** What the note says as a model opens: the step of the bare sheet is 0. */
export interface OpeningWords {
  text: string;
  /** The step the model opened at: the note is over once the visitor is at another. */
  step: number;
  /** The visitor's own place was taken up again, so the note offers to forget it. */
  resumed: boolean;
}

/**
 * The note shown as a model opens. At a saved step: a button that dismisses it, "Resumed at
 * step 9", and "Start over", which forgets the place and so stands at the other end. For a visitor
 * whom a link brought from outside the site: what the model is, its time and its paper. It stays
 * until dismissed, until the visitor moves to another step, or until Start over, which folds the
 * paper back to the bare sheet. The notes container and its status line are always in the page (a
 * landmark only while the note shows), so screen readers announce the note (politely, without the
 * buttons' names) when it appears. A focused button that disappears hands focus to `onFocusLost`.
 */
export function ResumeToast({
  note,
  onClose,
  onFocusLost,
}: {
  note: OpeningWords | null;
  onClose: () => void;
  onFocusLost: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const close = useCallback((): void => {
    const hadFocus = box.current?.contains(document.activeElement) ?? false;
    onClose();
    if (hadFocus) onFocusLost();
  }, [onClose, onFocusLost]);
  // Moving to another step ends the note.
  useEffect(() => {
    if (!note) return;
    return usePlayer.subscribe((s) => {
      if (s.target !== note.step) close();
    });
  }, [note, close]);
  return (
    <div
      className="tutorial-notes"
      // A region only while it holds the note: an empty landmark is one more stop for nothing.
      role={note ? 'region' : undefined}
      aria-label={note ? 'Notifications' : undefined}
    >
      <p className="visually-hidden" role="status">
        {note ? (note.resumed ? `${note.text}. Actions available.` : note.text) : ''}
      </p>
      {note ? (
        <div className={note.resumed ? 'tutorial-toast' : 'tutorial-toast is-welcome'} ref={box}>
          <button
            type="button"
            className="tutorial-toast-close"
            aria-label="Dismiss"
            title="Dismiss"
            onClick={close}
          >
            <Sign d={SIGNS.close} />
          </button>
          <p className="tutorial-toast-text">{note.text}</p>
          {note.resumed ? (
            <button
              type="button"
              className="ctl-quiet"
              onClick={() => {
                close();
                goTo(0);
              }}
            >
              Start over
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
