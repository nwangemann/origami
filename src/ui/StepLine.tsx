import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { TUTORIAL } from '../design/pages.ts';
import { endScrub, goTo, lineP, nudge, readP, scrub, usePlayer } from '../state/player.ts';
import { dotShown } from './stepDots.ts';

/**
 * The steps: a line with a knob (a native range input, so touch and assistive technology come
 * with it), the same for every model. It is for sweeping through the fold; the arrows are for one
 * step. A drag moves the playhead by the distance dragged, from where it was, so a press away from
 * the knob never makes the paper jump: a press that does not move becomes a tap, and the paper
 * plays to that step.
 */
/**
 * Keys on the focused track: whole steps, played (the native range would move p a fraction). The
 * line ends at the last step: the finish is the card's button. Page Up and Page Down are left to the
 * screen's keys, where they are Previous and Next.
 */
const TRACK_KEYS: Record<string, (n: number) => void> = {
  ArrowRight: () => nudge(1),
  ArrowUp: () => nudge(1),
  ArrowLeft: () => nudge(-1),
  ArrowDown: () => nudge(-1),
  Home: () => goTo(1),
  End: (n) => goTo(n),
};

/**
 * How far the playhead stands from the pointer (`offset` steps where the drag was gripped, at
 * `from`) once the pointer is at `v`. The line has no room past its ends, so an offset that would
 * keep the playhead short of an end runs out on the way there: every step is in reach of any grip.
 */
function offsetAt(v: number, from: number, offset: number, n: number): number {
  if (offset < 0 && v > from) return (offset * (n - v)) / (n - from);
  if (offset > 0 && v < from) return (offset * (v - 1)) / (from - 1);
  return offset;
}

interface StepLineProps {
  n: number;
  /** A drag began (true) or ended: the card holds still meanwhile. */
  onDrag?: (dragging: boolean) => void;
}

export function StepLine({ n, onDrag }: StepLineProps) {
  // The step going to: under a drag it changes once, on release, so a screen reader that speaks the
  // line's value is not told every step passed.
  const shown = usePlayer((s) => dotShown(s.target, n));
  const range = useRef<HTMLInputElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  /** The press on the track: where it began, the step under it, and the drag's offset. */
  const press = useRef<{
    id: number;
    x: number;
    dragging: boolean;
    offset: number;
    at: number | null;
  } | null>(null);
  // The handle follows p without rendering: a subscription writes the input and the fill.
  useEffect(() => {
    const show = (p: number, scrubbing: boolean): void => {
      const v = Math.min(n, Math.max(1, p));
      if (range.current && !scrubbing) range.current.value = String(v);
      fill.current?.style.setProperty('--frac', String(n > 1 ? (v - 1) / (n - 1) : 0));
    };
    show(lineP(usePlayer.getState().p), false);
    return usePlayer.subscribe((s) => show(lineP(s.p), s.scrubbing));
  }, [n]);
  const putBack = (el: HTMLInputElement): void => {
    el.value = String(Math.min(n, Math.max(1, lineP(readP()))));
  };
  const finish = (e: ReactPointerEvent<HTMLInputElement>, canceled: boolean): void => {
    const g = press.current;
    if (!g || g.id !== e.pointerId) return;
    press.current = null;
    if (g.dragging) {
      endScrub();
      onDrag?.(false);
    } else if (!canceled && g.at !== null) goTo(Math.round(g.at));
    else putBack(e.currentTarget);
  };
  return (
    <div className="step-track" ref={fill}>
      <input
        ref={range}
        type="range"
        min={1}
        max={n}
        step="any"
        defaultValue={shown}
        aria-label="Steps"
        aria-valuetext={`Step ${shown} of ${n}`}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          press.current = { id: e.pointerId, x: e.clientX, dragging: false, offset: 0, at: null };
        }}
        onPointerMove={(e) => {
          const g = press.current;
          if (!g || g.id !== e.pointerId || g.dragging) return;
          if (Math.abs(e.clientX - g.x) < TUTORIAL.dragThresholdPx) return;
          // The drag carries the playhead from where it is, not from under the pointer.
          g.dragging = true;
          onDrag?.(true);
          g.offset = g.at === null ? 0 : readP() - g.at;
        }}
        onInput={(e) => {
          const el = e.currentTarget;
          const v = Number(el.value);
          const g = press.current;
          if (!g) {
            // Set by assistive technology (no press, and the keys are handled below): a whole
            // step in the direction asked, or the step asked for, played.
            const d = v - lineP(readP());
            if (Math.abs(d) >= 0.5) goTo(Math.round(v));
            else if (d !== 0) nudge(Math.sign(d));
            putBack(el);
            return;
          }
          if (!g.dragging) {
            // Not a drag yet: remember the step pressed, and keep the handle where p is.
            g.at = v;
            putBack(el);
            return;
          }
          const p = Math.min(n, Math.max(1, v + offsetAt(v, g.at ?? v, g.offset, n)));
          el.value = String(p);
          scrub(p);
        }}
        onKeyDown={(e) => {
          const act = TRACK_KEYS[e.key];
          if (!act || e.altKey || e.ctrlKey || e.metaKey) return;
          e.preventDefault();
          act(n);
        }}
        onPointerUp={(e) => finish(e, false)}
        onPointerCancel={(e) => finish(e, true)}
        onBlur={() => {
          endScrub();
          onDrag?.(false);
        }}
      />
    </div>
  );
}
