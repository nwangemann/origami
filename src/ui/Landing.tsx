import { type MouseEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { published } from '../models/index.ts';
import { ROUTES, chooseAddress } from '../routes.ts';
import { onceMovable, useFinished, waitsToMove } from '../state/finished.ts';
import { ensureSolved } from '../state/solved.ts';
import {
  beginLanding,
  landingSeen,
  landingSolved,
  landingState,
  markLandingSeen,
  replayLanding,
  skipLanding,
  useLanding,
  type LandingPhase,
} from '../state/landing.ts';
import { usePlayer } from '../state/player.ts';
import { watchNamePicture } from '../state/sandName.ts';
import { latestPlace } from '../state/progress.ts';
import { AT_REST_CLASS } from '../state/seenKey.ts';
import { LANDING } from '../design/pages.ts';
import { stepCountOf } from '../stills/index.ts';
import { reducedMotion, useReducedMotion } from '../state/reducedMotion.ts';
import { useStage } from '../state/stage.ts';
import { rememberChoice, rememberedChoice } from '../state/chooser.ts';
import { askForChooser } from './chooserCode.ts';
import { arrivedFromThePage } from './arrival.ts';
import { landsOn } from './chooserLanding.ts';
import { carryOnOf } from './chooserWords.ts';
import {
  LandingCard,
  LandingFrame,
  LandingReady,
  LandingTitle,
  type Ink,
} from './LandingFrame.tsx';
import { opensHere, useLeaveTo, usePaperLeft } from './leaveTo.ts';
import { Notice } from './Notice.tsx';
import { sceneNotice, type NoticeKind } from './notices.ts';
import { SceneSlot } from './SceneSlot.tsx';
import { askForScene } from './scenes.ts';
import { useTitleFade } from './titleFade.ts';
import { askForTutorial } from './tutorialCode.ts';
import { finishedNow, loadFinishedModel, modelNow, useModel } from './useModel.ts';
import { passageOf, shownP } from '../state/passage.ts';
import { useFinishGuard } from './useFinishGuard.ts';
import { usePage } from './usePage.ts';
import { usePassing } from './usePassage.ts';
import { useAfterWait } from './waitSign.ts';
import { WaitSign } from './WaitSign.tsx';

/** The visit opens on the crane finished: it has been seen to fold, or nothing may move. */
const opensAtRest = (): boolean => landingSeen() || reducedMotion();

/** Phases in which the crane or the camera moves on its own: a key, click or scroll skips. */
const MOVING: readonly LandingPhase[] = ['loading', 'descent', 'fold', 'flourish'];

/**
 * Keys that never skip: those that only modify another, and Tab, which walks the page's controls
 * while the opening plays. The browser's own shortcuts do not either.
 */
const KEEPS_PLAYING = new Set([
  'Tab',
  'Shift',
  'Control',
  'Alt',
  'Meta',
  'AltGraph',
  'CapsLock',
  'Fn',
]);

/** Any key but Tab, or a scroll, skips the sequence to the crane at rest. */
function useSkipKeys(phase: LandingPhase): void {
  const moving = MOVING.includes(phase);
  useEffect(() => {
    if (!moving) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey || KEEPS_PLAYING.has(e.key)) return;
      skipLanding();
    };
    const onWheel = (): void => skipLanding();
    window.addEventListener('keydown', onKey);
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', onWheel);
    };
  }, [moving]);
}

/** Where an upright phone's inscription is in the sequence (`LandingTitle`). */
function inkOf(phase: LandingPhase, replayed: boolean, passing: boolean): Ink {
  // On the way back from another page the paper and the eye are not home yet.
  if (passing) return 'gone';
  if (phase === 'loading' || phase === 'rest') return 'stands';
  if (phase === 'descent') return replayed ? 'again' : 'leaves';
  return phase === 'out' ? 'out' : 'gone';
}

/** The model Begin opens the chooser on: the one last in sight there, else where the visitor is. */
const beginsWith = (): string => rememberedChoice() ?? landsOn() ?? LANDING.firstModelId;

/** The visitor's latest fold left part way, with the address that opens it there; null for none. */
function placeToCarryOn(): { words: string; id: string; to: string } | null {
  const place = latestPlace((id) =>
    published.some((entry) => entry.id === id) ? stepCountOf(id) : undefined,
  );
  if (!place) return null;
  const { id, step } = place;
  return { words: carryOnOf(id, step), id, to: `/fold/${id}?step=${step}` };
}

/** What the scene shows, for a screen reader. */
function sceneLabel(phase: LandingPhase): string {
  if (phase === 'descent' || phase === 'fold')
    return 'A square of indigo paper folds itself into a crane on a stone slab in a garden.';
  return 'A paper crane rests on a stone slab in a morning garden.';
}

/**
 * `/`: the garden. On a first visit the crane folds itself; a returning visitor finds it resting.
 * Begin leads to the chooser. A visitor who has left a model part way finds the way back into it
 * where the others are told what to have at hand.
 */
export function Landing() {
  usePage();
  const load = useModel(LANDING.modelId, opensAtRest);
  const model = load.status === 'ready' ? load.model : null;
  const phase = useLanding((s) => s.phase);
  const reduced = useReducedMotion();
  // The scale under the name: the crane's steps, which the built page knows before the model has
  // arrived, and the step the crane is on.
  const [steps] = useState(() => stepCountOf(LANDING.modelId));
  const step = usePlayer((s) => s.target);
  const [replayed, setReplayed] = useState(false);
  const leaveTo = useLeaveTo();
  const begin = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  useTitleFade(title);
  // Begin fades in after the title on a first visit only; otherwise it is simply there.
  const [intro] = useState(() => !landingSeen());
  // A first visit, or one come to from another page: what stands beside Begin has its room before
  // the scene is in, so Begin does not move aside as it appears.
  const [roomBeside] = useState(() => arrivedFromThePage() || !landingSeen());

  const [place] = useState(placeToCarryOn);

  // Come to in a passage (from the chooser or the crane's page, or Back on the way to the
  // chooser): the scene is in sight.
  const [arriving] = useState(() =>
    passageOf(modelNow(LANDING.modelId) ?? finishedNow(LANDING.modelId) ?? null),
  );
  const passing = usePassing();
  useEffect(() => {
    if (!model) return;
    beginLanding(model, opensAtRest() || arriving, arriving);
    let live = true;
    const solved = (): void => {
      if (live) landingSolved();
    };
    // A crane at rest from its own file has its motions brought in by the scene, once it shows.
    if (waitsToMove(model)) onceMovable(model, solved);
    else void ensureSolved(model).then(solved);
    return () => {
      live = false;
    };
  }, [model, arriving]);
  useEffect(() => askForScene('landing'), []);
  useEffect(() => watchNamePicture(), []);
  useSkipKeys(phase);
  const guardWatch = useFinishGuard(phase === 'rest');
  // Heard by the element itself: the canvas in it is not this component's, so React would not pass
  // a press on it up to a handler here.
  useEffect(() => {
    const el = stage.current;
    el?.addEventListener('pointerdown', skipLanding);
    return () => el?.removeEventListener('pointerdown', skipLanding);
  }, []);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    // Development handle for scripts that time the sequence.
    Object.assign(window, { __landing: { state: landingState, player: usePlayer } });
  }, []);

  // Come to from another page of the site: focus goes to Begin rather than to the page.
  useEffect(() => {
    if (arrivedFromThePage() && document.activeElement === document.body)
      begin.current?.focus({ preventScroll: true });
  }, []);

  /**
   * Begin leads to the chooser. It opens on the garden's own crane, and the paper on the stone folds
   * on to its end as the eye travels to the chooser's view of it; once another model was last in
   * sight there or last folded it opens on that one, another paper, and the way is through mist.
   */
  const onBegin = (): void => {
    markLandingSeen();
    const id = beginsWith();
    rememberChoice(id);
    leaveTo(chooseAddress(id), id === LANDING.modelId ? model : null);
  };

  /** Back into the model left part way: another paper than the garden's, so through mist. */
  const onCarryOn = (e: MouseEvent<HTMLAnchorElement>): void => {
    if (!place || !opensHere(e)) return;
    e.preventDefault();
    markLandingSeen();
    rememberChoice(place.id);
    leaveTo(place.to, null);
  };

  // The title, Begin and the list stay whatever fails; one line over them says what did.
  const [sceneFailed, setSceneFailed] = useState<NoticeKind | null>(null);
  const onSceneFail = useCallback((e: unknown) => setSceneFailed(sceneNotice(e)), []);
  const lost = useStage((s) => s.lost);
  const noMotions = useFinished((s) => s.failed === LANDING.modelId);
  // "Watch the crane fold" before the motions are in: a wait like the first, with the same line.
  const moveWaits = useFinished((s) => s.wanted === LANDING.modelId);
  const failure: NoticeKind | null =
    sceneFailed ?? (load.status === 'error' || noMotions ? 'scene' : lost ? 'lost' : null);
  const said = useAfterWait(failure !== null);

  const shown = arriving || (phase !== 'loading' && phase !== 'out');
  usePaperLeft({
    // One whose motions are on their way cannot fold on to its end.
    paper: () =>
      model && shown && !failure && !waitsToMove(model) ? { model, fromP: shownP() } : null,
    // The sheet whole; on an upright phone, which has none, its two parts.
    words: '.landing-card, .landing-title, .landing-actions, .landing-corner',
    back: [],
  });
  // What the way to the chooser needs is asked for once the scene is in sight.
  useEffect(() => {
    if (!shown) return;
    askForChooser();
    askForScene('chooser');
    // The paper Begin puts on the stone; one that cannot be had is asked for again, and told, there.
    loadFinishedModel(beginsWith()).catch(() => {});
    if (place) askForTutorial();
  }, [shown, place]);
  // The still under the scene is the view this visit opens on. The built page has already marked
  // it; a visit that comes from another page of the site, or on the development server, has not.
  useLayoutEffect(() => {
    document.documentElement.classList.toggle(AT_REST_CLASS, opensAtRest());
  }, []);
  // Once the scene has faded in over the still it is gone, so a replay fades through plain washi.
  // The still is for a visit that opens here: a page come to from within the site has none.
  const [open, setOpen] = useState(() => arriving || arrivedFromThePage());
  useEffect(() => {
    if (!shown || open) return;
    const id = setTimeout(() => setOpen(true), LANDING.sceneFadeMs);
    return () => clearTimeout(id);
  }, [shown, open]);
  // Beside Begin (under it on an upright phone), one place for two things: while the opening plays,
  // that it can be skipped; at rest, the way to see it again.
  const skippable = !reduced && (phase === 'descent' || phase === 'fold' || phase === 'flourish');
  const besideBegin = !reduced && (phase !== 'loading' || (roomBeside && !failure));
  return (
    <LandingFrame open={open} passage={arriving}>
      <div
        className={shown ? 'landing-stage is-shown' : 'landing-stage'}
        role="img"
        aria-label={sceneLabel(phase)}
        ref={stage}
      >
        {model ? <SceneSlot view="landing" model={model} onFail={onSceneFail} /> : null}
      </div>
      <LandingCard>
        <LandingTitle
          ref={title}
          steps={model?.steps.length ?? steps}
          at={model ? step : 0}
          ink={inkOf(phase, replayed, passing)}
        >
          {failure && said ? (
            <Notice about={failure} />
          ) : (
            <WaitSign over={phase !== 'loading' && !failure && !moveWaits} />
          )}
        </LandingTitle>
        <div className="landing-actions">
          <button
            ref={begin}
            type="button"
            className={intro ? 'ctl-main landing-begin is-intro' : 'ctl-main landing-begin'}
            onClick={onBegin}
          >
            Begin
          </button>
          {place ? (
            <Link href={place.to} className="landing-watch landing-carry" onClick={onCarryOn}>
              {place.words}
            </Link>
          ) : (
            <LandingReady />
          )}
          {besideBegin ? (
            <div className="landing-beside">
              <p className={skippable ? 'landing-skip is-shown' : 'landing-skip'}>
                Tap or press any key to skip.
              </p>
              <button
                type="button"
                className="landing-watch"
                style={phase === 'rest' ? undefined : { visibility: 'hidden' }}
                onClickCapture={guardWatch}
                onClick={() => {
                  setReplayed(true);
                  replayLanding();
                }}
              >
                Watch the crane fold
              </button>
            </div>
          ) : null}
        </div>
      </LandingCard>
      <Link className="landing-credits" href={ROUTES.credits}>
        Credits
      </Link>
    </LandingFrame>
  );
}
