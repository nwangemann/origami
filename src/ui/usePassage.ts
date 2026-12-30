import { useEffect, useLayoutEffect, useState } from 'react';
import type { Model } from '../engine/types.ts';
import { seenFrom } from '../scene/eyeNow.ts';
import { hurryPassage, passageOf, passageWaits, turnPassage } from '../state/passage.ts';
import { dropPassageWords, forgetPassageHurry, hurryPassageWords } from './passageWords.ts';

/** What a press always reaches, passage or not: links, and what a notice or the waiting line offers. */
const FREE = 'a, .stage-note, .notice';

/** What carries a page's controls and comes into sight as the passage runs. */
const WORDS = '.tutorial-card, .chooser-names';

/** Keys that only modify another key hurry nothing. */
const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'Fn', 'Tab']);

/**
 * A model's page that was come to in a passage (`src/state/passage.ts`), while the passage runs:
 * a tap or a key hurries it, and a control or key pressed then is pressed again once the paper
 * lies, so that no step is asked for under paper that is still on its way and none is lost; Escape goes back; and Back, by any means, turns the passage round from
 * where the eye and the paper are, for the landing to take. True when the page was come to in a passage.
 */
export function usePassage(model?: Model): boolean {
  const [came] = useState(() => passageOf(model));
  useEffect(() => {
    if (!came) return;
    const running = (): boolean => passageOf(model);
    const hurry = (): void => {
      hurryPassage();
      hurryPassageWords();
    };
    // A control pressed on the way counts: the last one is pressed again once the paper lies.
    let kept: (() => void) | null = null;
    let watch = 0;
    const keep = (again: () => void): void => {
      kept = again;
      if (watch !== 0) return;
      const look = (): void => {
        watch = 0;
        if (running()) watch = requestAnimationFrame(look);
        else {
          const press = kept;
          kept = null;
          press?.();
        }
      };
      watch = requestAnimationFrame(look);
    };
    // Only a press the visitor could aim: one made once the words it lies among are in sight.
    const inSight = (): boolean => {
      const words = document.querySelector(WORDS);
      return words instanceof HTMLElement && Number(getComputedStyle(words).opacity) > 0.5;
    };
    let aimed = false;
    const onKey = (e: KeyboardEvent): void => {
      if (!running() || e.ctrlKey || e.metaKey || e.altKey || MODIFIERS.has(e.key)) return;
      // A link or a notice's button under focus keeps its own keys.
      if (e.target instanceof Element && e.target.closest(FREE) && e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        // On a model's page Escape goes back, which turns the passage round. On the page gone
        // back to it only hurries: a second Escape must not leave the site.
        if (model) history.back();
        else hurry();
        return;
      }
      const seen = inSight();
      hurry();
      if (!seen) return;
      const { key, code, shiftKey } = e;
      const to = e.target;
      keep(() => {
        if (to instanceof Node && !to.isConnected) return;
        const again = new KeyboardEvent('keydown', {
          key,
          code,
          shiftKey,
          bubbles: true,
          cancelable: true,
        });
        (to ?? window).dispatchEvent(again);
      });
    };
    const onPress = (e: Event): void => {
      if (!running()) return;
      // Ways out and a notice's offer need no paper: they work at every moment.
      if (e.target instanceof Element && e.target.closest(FREE)) return;
      e.preventDefault();
      e.stopPropagation();
      // Judged as the press begins, before it hurries anything.
      if (e.type === 'pointerdown') aimed = inSight();
      hurry();
      if (e.type !== 'click') return;
      const control = e.target instanceof Element ? e.target.closest('button, label') : null;
      if (control instanceof HTMLElement && aimed) {
        keep(() => {
          if (control.isConnected && !control.matches(':disabled')) control.click();
        });
      }
    };
    const presses = ['pointerdown', 'click'] as const;
    window.addEventListener('keydown', onKey, true);
    for (const type of presses) window.addEventListener(type, onPress, true);
    return () => {
      cancelAnimationFrame(watch);
      window.removeEventListener('keydown', onKey, true);
      for (const type of presses) window.removeEventListener(type, onPress, true);
    };
  }, [came, model]);
  // The page is left before the passage is over (Back, by any means): it turns round, in the commit
  // that takes the page away, before the page gone back to mounts its scene. The address has
  // changed by then; a mount that React only rehearses in development leaves it as it is.
  useLayoutEffect(() => {
    if (!came) return;
    const here = location.pathname;
    return () => {
      if (location.pathname === here) return;
      // A passage that waits to be taken is a new one, started as this page is left.
      if (!passageOf(model) || passageWaits()) return;
      dropPassageWords();
      forgetPassageHurry();
      turnPassage(seenFrom);
    };
  }, [came, model]);
  return came;
}

/** On the page's root while a passage runs on the page in sight (src/index.css; the tests wait on it). */
const PASSING_CLASS = 'is-passing';

/**
 * True while the passage this page was come to in still runs: what belongs to the paper at rest
 * (a hint, a held press) waits for it to end.
 */
export function usePassing(model?: Model): boolean {
  const [passing, setPassing] = useState(() => passageOf(model));
  useLayoutEffect(() => {
    if (!passing) return;
    const root = document.documentElement;
    root.classList.add(PASSING_CLASS);
    let watch = requestAnimationFrame(function look() {
      if (passageOf(model)) watch = requestAnimationFrame(look);
      else setPassing(false);
    });
    return () => {
      cancelAnimationFrame(watch);
      root.classList.remove(PASSING_CLASS);
    };
  }, [passing, model]);
  return passing;
}
