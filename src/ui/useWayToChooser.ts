import { useEffect, useLayoutEffect } from 'react';
import type { Model } from '../engine/types.ts';
import { LANDING } from '../design/pages.ts';
import { rememberChoice } from '../state/chooser.ts';
import { waitsToMove } from '../state/finished.ts';
import { glimpsed } from '../state/glimpse.ts';
import { idle } from '../state/idle.ts';
import { passageOf, shownP } from '../state/passage.ts';
import { useStage } from '../state/stage.ts';
import { askForChooser } from './chooserCode.ts';
import { usePaperLeft } from './leaveTo.ts';
import { askForScene } from './scenes.ts';

/**
 * A model's page and the pages it is left for. The chooser opens on this model next, and when
 * the page is left for it (Back, Escape, "Fold another") with all of it in, the paper folds on
 * to its end in a passage while the eye travels to the chooser's resting view
 * (`src/state/passage.ts`). The garden's own model leaves for the garden the same way. A passage
 * that is still running is turned round instead (`usePassage`).
 */
export function useWayToChooser(model: Model): void {
  const drew = useStage((s) => s.drew);
  useEffect(() => {
    if (!drew) return;
    let live = true;
    void idle().then(() => {
      if (!live) return;
      askForChooser();
      askForScene('chooser');
      if (model.id === LANDING.modelId) askForScene('landing');
    });
    return () => {
      live = false;
    };
  }, [drew, model]);
  useLayoutEffect(() => {
    rememberChoice(model.id);
  }, [model]);
  usePaperLeft({
    // One whose motions are on their way cannot fold on to its end.
    paper: () =>
      waitsToMove(model)
        ? null
        : { model, fromP: glimpsed() && !passageOf() ? model.steps.length : shownP() },
    words: '.tutorial-card, .tutorial-top',
    back: ['chooser', 'landing'],
  });
}
