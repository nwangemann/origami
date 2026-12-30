import { useEffect, type RefObject } from 'react';
import { setXray, useHelperToggles } from '../state/helpers.ts';
import { goTo, replay, usePlayer, watchSlowly } from '../state/player.ts';
import type { OfferedHelpers } from './stepHelpers.ts';
import { swipeStep } from './swipe.ts';

/** Keys a focused steps line uses itself. Page Up and Page Down are the screen's, there too. */
const RANGE_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);

/** Elements that press on Space and Enter. */
const PRESSABLE = 'button, a[href], summary, select, [role="button"], [role="link"]';

/** True when the focused element handles this key itself, so the screen must leave it alone. */
function ownedByFocus(el: Element | null, key: string): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) {
    if (el.type === 'range') return RANGE_KEYS.has(key);
    if (['button', 'submit', 'reset', 'checkbox', 'radio'].includes(el.type)) {
      return key === ' ' || key === 'Enter';
    }
    return true; // a text-like field takes every key
  }
  return (key === ' ' || key === 'Enter') && el.closest(PRESSABLE) !== null;
}

/** One step on or back from where the visitor is; on from the last step is the finish. */
export interface Moves {
  /** `repeat`: a key held down, which runs through the steps and stops at the last. */
  next: (repeat?: boolean) => void;
  back: () => void;
}

/**
 * The tutorial's keys: →, Space or Page Down next, ← or Page Up previous (a slide clicker sends the
 * Page keys, so they mean the same wherever focus is), Home and End the first and last step,
 * R replays the step, S watches it slowly and X turns x-ray on or off where the step offers them,
 * Esc goes to the garden. A key the focused control uses (a range input's arrows, a
 * button's Space) stays with that control, and keys with Ctrl, Alt or Meta are left to the
 * browser. The letter keys act only while focus is in the instruction card, the part of the
 * screen they belong to (WCAG 2.1.4), so a stray letter (typed, or heard by speech input) does
 * nothing elsewhere. While a dialog is open every key is the dialog's.
 */
export function useTutorialKeys(
  card: RefObject<HTMLElement | null>,
  toGarden: () => void,
  offered: OfferedHelpers,
  { next, back }: Moves,
): void {
  const { watchSlowly: slow, xray } = offered;
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return;
      if (document.querySelector('dialog:modal')) return;
      if (ownedByFocus(document.activeElement, e.key)) return;
      const inCard = card.current?.contains(document.activeElement) ?? false;
      let act: (() => void) | null = null;
      switch (e.key) {
        case 'ArrowRight':
        case ' ':
        case 'PageDown':
          act = () => next(e.repeat);
          break;
        case 'ArrowLeft':
        case 'PageUp':
          act = back;
          break;
        case 'Home':
          act = () => goTo(1);
          break;
        case 'End':
          act = () => goTo(usePlayer.getState().n);
          break;
        case 'r':
        case 'R':
          if (!e.repeat && inCard) act = replay;
          break;
        case 's':
        case 'S':
          if (!e.repeat && inCard && slow) act = watchSlowly;
          break;
        case 'x':
        case 'X':
          if (!e.repeat && inCard && xray) act = () => setXray(!useHelperToggles.getState().xray);
          break;
        case 'Escape':
          if (!e.repeat) act = toGarden;
          break;
      }
      if (!act) return;
      e.preventDefault();
      act();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [card, toGarden, slow, xray, next, back]);
}

/**
 * A horizontal swipe on the card changes the step: left for the next, right for the
 * previous, by touch or pen only (a mouse selects text). It never starts on the steps line,
 * which scrubs sideways itself, or on the helpers and the row of controls, so a tap there stays a
 * tap. The card is `touch-action: pan-y`, so a vertical drag scrolls it
 * and the browser cancels the swipe. The scene's orbit listens on the canvas's own element, and
 * the card lies over it as a sibling, not inside it, so a press on the card never orbits and a drag
 * on the scene never swipes.
 */
export function useCardSwipe(card: RefObject<HTMLElement | null>, { next, back }: Moves): void {
  useEffect(() => {
    const el = card.current;
    if (!el) return;
    let press: { id: number; x: number; y: number; t: number } | null = null;
    const down = (e: PointerEvent): void => {
      if (e.pointerType === 'mouse' || !e.isPrimary) {
        press = null;
        return;
      }
      if (e.target instanceof Element && e.target.closest('.tutorial-progress, .tutorial-foot'))
        return;
      press = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
    };
    const up = (e: PointerEvent): void => {
      const g = press;
      if (!g || g.id !== e.pointerId) return;
      press = null;
      const step = swipeStep(e.clientX - g.x, e.clientY - g.y, e.timeStamp - g.t);
      if (step > 0) next();
      else if (step < 0) back();
    };
    const cancel = (e: PointerEvent): void => {
      if (press?.id === e.pointerId) press = null;
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
    };
  }, [card, next, back]);
}
