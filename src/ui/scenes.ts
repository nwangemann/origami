import { passageOf, shownProgress } from '../state/passage.ts';
import type { ComponentType } from 'react';
import { askTwice } from '../askTwice.ts';
import type { Model } from '../engine/types.ts';
import { WASH } from '../scene/garden/numbers.ts';
import { loadPaperMesh } from '../scene/paper/lazyPaper.ts';
import type { StageProps } from '../scene/Stage.tsx';
import type { SceneView } from '../state/scene.ts';

/** What a view puts on the stage: its paper, its clocks and its camera. */
export interface SceneProps {
  model: Model;
  /** The step (0-based) drawn in x-ray, or null. */
  xrayStep: number | null;
}

/** A view's code: the stage, which is the same component for every view, and what goes on it. */
export interface SceneCode {
  Stage: ComponentType<StageProps>;
  Scene: ComponentType<SceneProps>;
  /** The slab is washed and dries with the fold. */
  washed: boolean;
  /** The share of the fold the light is set for, where it is not the player's. */
  progress?: () => number;
}

/**
 * The views, each with three.js in chunks apart from the pages' shells. A chunk that cannot be
 * had, asked for twice, is a rejection; the next visit asks again.
 */
const VIEWS: Record<SceneView, () => Promise<SceneCode>> = {
  landing: () =>
    import('../scene/LandingScene.tsx').then((m) => ({
      Stage: m.Stage,
      Scene: m.LandingScene,
      washed: WASH.on,
    })),
  tutorial: () =>
    import('../scene/TutorialScene.tsx').then((m) => ({
      Stage: m.Stage,
      Scene: m.TutorialScene,
      washed: false,
    })),
  chooser: () =>
    import('../scene/ChooserScene.tsx').then((m) => ({
      Stage: m.Stage,
      Scene: m.ChooserScene,
      washed: false,
      progress: finishedLight,
    })),
};

/** A finished model's light: the fold's end, and on the way there the paper's own share. */
const finishedLight = (): number => (passageOf() ? shownProgress() : 1);

const loaded: Partial<Record<SceneView, SceneCode>> = {};

export async function loadScene(view: SceneView): Promise<SceneCode> {
  return (loaded[view] ??= await askTwice(VIEWS[view]));
}

/** A view's code if it has come already. */
export const sceneNow = (view: SceneView): SceneCode | undefined => loaded[view];

const askAgainLater = (): void => {};

/**
 * Starts downloading a page's scene, and the paper, which the scene loads lazily. The page asks as
 * it mounts, so the scene does not wait for the model, nor for the tutorial's own code. A failure
 * here is not the last word: the scene is asked for again when the page has a model to show, and
 * the page says so if that fails too.
 */
export function askForScene(view: SceneView): void {
  loadScene(view).catch(askAgainLater);
  loadPaperMesh().catch(askAgainLater);
}
