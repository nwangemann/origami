// The one way from a page to another. A paper that rests in sight here and is the paper of the page
// that comes goes along with the visitor, in a passage (`src/state/passage.ts`); any other way is
// through mist. A page says what it has in sight (`usePaperLeft`) and a control says where it leads
// (`useLeaveTo`); which of the two it is, is decided here, for Back and Forward too.
import { type MouseEvent, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation } from 'wouter';
import type { Model } from '../engine/types.ts';
import { LANDING } from '../design/pages.ts';
import { ROUTES, routerBase } from '../routes.ts';
import { seenFrom } from '../scene/eyeNow.ts';
import { passageOf, startPassage, type PassageStart } from '../state/passage.ts';
import { reducedMotion } from '../state/reducedMotion.ts';
import type { SceneView } from '../state/scene.ts';
import { useStage } from '../state/stage.ts';
import { chooserIsIn } from './chooserCode.ts';
import { leavesThroughMist, leaveThroughMist, onLeaving } from './leaving.ts';
import { leavePassageWords } from './passageWords.ts';
import { sceneNow } from './scenes.ts';
import { tutorialIsIn } from './tutorialCode.ts';
import { askForModel, finishedNow } from './useModel.ts';

/** What a page has in sight as it is left. */
interface PageLeft {
  /** The paper as it is drawn, or null when it cannot set out from here. Read at that moment. */
  paper: () => Omit<PassageStart, 'from'> | null;
  /** The page's words, a selector: copies of them stay a moment over the page that comes. */
  words: string;
  /** The pages that Back and Forward reach in a passage as well. */
  back: readonly SceneView[];
}

/** The page in sight. */
let page: PageLeft | null = null;

/** The page with a scene that `address` leads to, under whatever folder the site lies in. */
function viewAt(address: string): SceneView | null {
  const base = routerBase(import.meta.env.BASE_URL);
  const path = (address.startsWith(base) ? address.slice(base.length) : address).split('?')[0]!;
  const route = path.replace(/\/$/, '') || '/';
  if (route === ROUTES.home) return 'landing';
  if (route === ROUTES.choose) return 'chooser';
  return /^\/fold\/[^/]+$/.test(route) ? 'tutorial' : null;
}

/** Whether a page's code has come; the landing's comes with the app. */
const CODE_IS_IN: Record<SceneView, () => boolean> = {
  landing: () => true,
  chooser: chooserIsIn,
  tutorial: tutorialIsIn,
};

/** Whether `model`, at rest in sight, can go along to `view` now: all of that page is in. */
function goesAlong(model: Model, view: SceneView): boolean {
  const { drew, lost } = useStage.getState();
  return (
    !reducedMotion() &&
    drew &&
    !lost &&
    (view !== 'landing' || model.id === LANDING.modelId) &&
    finishedNow(model.id) === model &&
    CODE_IS_IN[view]() &&
    sceneNow(view) !== undefined
  );
}

/** Starts the passage to `view`, of `model` alone when one is named; false where there is none. */
function startsPassage(view: SceneView | null, model?: Model): boolean {
  const paper = page?.paper();
  if (!page || !paper || !view || (model && paper.model !== model)) return false;
  if (!goesAlong(paper.model, view)) return false;
  // Its motions, if they are still on their way: the paper opens when they have come.
  if (view === 'tutorial') askForModel(paper.model.id);
  startPassage({ ...paper, from: seenFrom });
  leavePassageWords(page.words);
  return true;
}

/**
 * Called by each page that shows a paper. A Back or Forward is heard as the address changes,
 * before the next page is rendered, which then finds the passage started; one that still runs is
 * turned round instead (`usePassage`).
 */
export function usePaperLeft(left: PageLeft): void {
  const now = useRef(left);
  useLayoutEffect(() => {
    now.current = left;
    if (page) page = left;
  });
  useLayoutEffect(() => {
    page = now.current;
    return () => {
      page = null;
    };
  }, []);
  useEffect(
    () =>
      onLeaving((to) => {
        const view = viewAt(to);
        if (view && !passageOf() && page?.back.includes(view)) startsPassage(view);
      }),
    [],
  );
}

/**
 * `leaveTo(address, model)` leaves the page in sight for `address`, which shows `model` (null for a
 * page that shows another paper than this one). While a page already leaves it does nothing.
 */
export function useLeaveTo(): (address: string, model: Model | null, state?: unknown) => void {
  const [, navigate] = useLocation();
  return useCallback(
    (address, model, state) => {
      if (leavesThroughMist()) return;
      const go = (): void => navigate(address, { state });
      if (model && startsPassage(viewAt(address), model)) go();
      else leaveThroughMist(go);
    },
    [navigate],
  );
}

/** A press on a link that opens it here, and not in a tab or window of its own. */
export const opensHere = (e: MouseEvent): boolean =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
