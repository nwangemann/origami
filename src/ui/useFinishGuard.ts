import { useCallback, useEffect, useRef, type MouseEvent } from 'react';
import { TUTORIAL } from '../design/pages.ts';

/** The last press: when it began and ended, and what it began on. */
interface Press {
  began: number;
  ended: number;
  on: EventTarget | null;
}

/**
 * On the finished card "Fold another" stands where Finish stood. A press that began before the
 * card had been in sight for `finishGuardMs` was meant for Finish (a second tap, a key held
 * down), so its click is dropped; one that began later acts at once. A key's repeats
 * belong to the press that started them. A click with no press of its own (a screen reader's,
 * also just after a stray tap elsewhere on the page) is judged by its own moment.
 *
 * The landing has the same case: "Watch the crane fold" comes where the word on skipping stood.
 *
 * Returns the capturing click handler for the finished card's ways on.
 */
export function useFinishGuard(finished: boolean): (e: MouseEvent) => void {
  const shownAt = useRef(0);
  const press = useRef<Press>({ began: 0, ended: Number.NEGATIVE_INFINITY, on: null });
  useEffect(() => {
    if (finished) shownAt.current = performance.now();
  }, [finished]);
  useEffect(() => {
    const begin = (e: Event): void => {
      press.current = { began: performance.now(), ended: Number.POSITIVE_INFINITY, on: e.target };
    };
    const end = (): void => {
      press.current.ended = performance.now();
    };
    const isPress = (e: KeyboardEvent): boolean => e.key === 'Enter' || e.key === ' ';
    const onKeyDown = (e: KeyboardEvent): void => {
      if (isPress(e) && !e.repeat) begin(e);
    };
    const onKeyUp = (e: KeyboardEvent): void => {
      if (isPress(e)) end();
    };
    const opts = { capture: true, passive: true } as const;
    document.addEventListener('pointerdown', begin, opts);
    document.addEventListener('pointerup', end, opts);
    document.addEventListener('pointercancel', end, opts);
    document.addEventListener('keydown', onKeyDown, opts);
    document.addEventListener('keyup', onKeyUp, opts);
    // A press whose end goes to another window ends here.
    window.addEventListener('blur', end);
    return () => {
      document.removeEventListener('pointerdown', begin, opts);
      document.removeEventListener('pointerup', end, opts);
      document.removeEventListener('pointercancel', end, opts);
      document.removeEventListener('keydown', onKeyDown, opts);
      document.removeEventListener('keyup', onKeyUp, opts);
      window.removeEventListener('blur', end);
    };
  }, []);
  return useCallback((e: MouseEvent) => {
    const now = performance.now();
    const { began, ended, on } = press.current;
    // A press on something that still stands elsewhere on the page (the scene) made no click
    // here. One on the row that the ways on replaced did: that row is gone from the page.
    const stray = on instanceof Node && on.isConnected && !e.currentTarget.contains(on);
    const from = !stray && now - ended < TUTORIAL.pressToClickMs ? began : now;
    if (from - shownAt.current >= TUTORIAL.finishGuardMs) return;
    e.preventDefault();
    e.stopPropagation();
  }, []);
}
