import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'wouter';
import { atRest } from '../engine/motion/playhead.ts';
import type { Model } from '../engine/types.ts';
import { CARD_WORDS, TUTORIAL } from '../design/pages.ts';
import { siteOf } from '../modelSites.ts';
import { ResetViewPill } from '../scene/ResetViewPill.tsx';
import {
  askFinish,
  finishPhase,
  flourishLift,
  leaveFinish,
  loadFinish,
  sunWarmth,
  showsFinish,
  useFinish,
} from '../state/finish.ts';
import { burstFrameOf } from '../state/garden.ts';
import { askGlimpse, useGlimpse } from '../state/glimpse.ts';
import { setAltAngle, setXray, useHelperToggles } from '../state/helpers.ts';
import {
  endScrub,
  goTo,
  loadPlayer,
  nudge,
  playhead,
  replay,
  scrub,
  usePlayer,
} from '../state/player.ts';
import { chooseAddress, WATCH_PARAM } from '../routes.ts';
import { useStage } from '../state/stage.ts';
import { atEndOf } from '../state/visit.ts';
import { useTier } from '../state/tier.ts';
import { finishesOf, saveStep } from '../state/progress.ts';
import { useOpeningGround, type Ground } from '../stills/index.ts';
import { openingKind } from '../stills/shapes.ts';
import { arrivedFromThePage } from './arrival.ts';
import {
  finishedTitleOf,
  finishLinesOf,
  nameInSentence,
  nextOf,
  welcomeOf,
} from './chooserWords.ts';
import { describeStep } from './describe.ts';
import { HelperControls } from './HelperControls.tsx';
import { Notice } from './Notice.tsx';
import { sceneNotice, type NoticeKind } from './notices.ts';
import { ResumeToast, type OpeningWords } from './ResumeToast.tsx';
import { SavePicture } from './SavePicture.tsx';
import { SceneSlot } from './SceneSlot.tsx';
import { callOffPassage } from './callOffPassage.ts';
import { usePassage, usePassing } from './usePassage.ts';
import { opensHere, useLeaveTo } from './leaveTo.ts';
import { useWayToChooser } from './useWayToChooser.ts';
import { Sign } from './Sign.tsx';
import { SIGNS } from './signs.ts';
import { StepLine } from './StepLine.tsx';
import {
  offeredHelpers,
  offersAny,
  useOfferedHelpers,
  type OfferedHelpers,
} from './stepHelpers.ts';
import { useShownStep } from './stepDots.ts';
import {
  markLinked,
  openedByLink,
  openingStep,
  placeRank,
  placeToPass,
  searchAtStep,
} from './stepParam.ts';
import { TutorialShell, TutorialTop } from './TutorialShell.tsx';
import { useCardInset } from './useCardInset.ts';
import { useWholeLines } from './useWholeLines.ts';
import { useFinishGuard } from './useFinishGuard.ts';
import { putCardIn, useSampleCard } from '../state/card.ts';
import { useFinished } from '../state/finished.ts';
import { usePage } from './usePage.ts';
import { Keepsake } from './Keepsake.tsx';
import { useModel } from './useModel.ts';
import { useScreenAwake } from './useScreenAwake.ts';
import { useCardSwipe, useTutorialKeys, type Moves } from './useTutorialInput.ts';
import { useAfterWait } from './waitSign.ts';
import { WaitSign } from './WaitSign.tsx';
import { Watch } from './Watch.tsx';

/**
 * Keeps `?step=` at the step the player is on (replacing the entry, so Back leaves the screen). The
 * rest of the address, its fragment and the entry's state stay as they are.
 */
function useStepInUrl(): void {
  const target = usePlayer((s) => s.target);
  const [path, navigate] = useLocation();
  const [params] = useSearchParams();
  const current = params.get('step');
  useEffect(() => {
    if (current === (target >= 1 ? String(target) : null)) return;
    const { search, hash } = window.location;
    navigate(path + searchAtStep(search, target) + hash, {
      replace: true,
      state: history.state as unknown,
    });
  }, [target, current, path, navigate]);
}

/**
 * Saves the step the address follows (the player's target: always a whole step, the step being
 * replayed during a replay) whenever it changes after the model has loaded. A visit that a link
 * opened saves nothing until it is past `toPass`; from then on it saves like any other. Until then
 * only folding on counts: a jump, a drag or a step back is one more look, and the first move after
 * it is not saved either.
 */
function useSaveProgress(id: string, toPass: number | null): void {
  const guard = useRef(toPass);
  useEffect(() => markLinked(guard.current !== null), []);
  const save = useCallback(
    (step: number, finished = false): void => {
      if (guard.current !== null) {
        if (placeRank(step, finished) <= guard.current) return;
        guard.current = null;
        markLinked(false);
      }
      saveStep(id, step, usePlayer.getState().n, finished);
    },
    [id],
  );
  useEffect(
    () =>
      usePlayer.subscribe((s, prev) => {
        if (s.target === prev.target) return;
        if (toPass !== null && guard.current !== null) {
          const foldedOn = s.target === prev.target + 1 && !s.scrubbing;
          if (!foldedOn) guard.current = Math.max(toPass, s.target + 1);
        }
        save(s.target);
      }),
    [save, toPass],
  );
  // On the last step the place is also whether the visitor went on to the finish, or came back.
  useEffect(
    () =>
      useFinish.subscribe(({ phase }) => {
        const { n, target } = usePlayer.getState();
        // Folding the last step again leaves the finish at once; a page that closes on it does not.
        if (phase !== 'none' || (target === n && !atRest(playhead()))) save(n, showsFinish(phase));
      }),
    [save],
  );
}

/**
 * One step on or back, for the row's buttons, the keys and a swipe. On from the last step is the
 * finish, once its fold has played: a held key stops at the last step, and so does a press that
 * comes within `finishGuardMs` of it, which was meant for Next. Back from the finish is the last
 * step with its words.
 */
function useMoves(n: number): Moves {
  const last = usePlayer((s) => s.target >= n);
  const since = useRef(0);
  useEffect(() => {
    if (last) since.current = performance.now();
  }, [last]);
  return useMemo(
    () => ({
      next: (repeat = false) => {
        const { target, before } = usePlayer.getState();
        if (target < n || (before && !repeat)) nudge(1);
        else if (!repeat && performance.now() - since.current >= TUTORIAL.finishGuardMs)
          askFinish();
      },
      back: () => {
        if (!leaveFinish()) nudge(-1);
      },
    }),
    [n],
  );
}

/** X-ray and the other angle turn off on a step that does not offer them, and on leaving. */
function useHelperTogglesFollow(offered: OfferedHelpers): void {
  useEffect(() => {
    if (!offered.xray) setXray(false);
    if (!offered.altAngle) setAltAngle(false);
  }, [offered]);
  useEffect(
    () => () => {
      setXray(false);
      setAltAngle(false);
    },
    [],
  );
}

/**
 * The card's row changes when the model rests finished and when it leaves that (Replay, Help and
 * Next ↔ the finished model's ways on): a focused button that goes with it hands focus to
 * `focusCard`, not to the page.
 */
function useFocusStaysInCard(
  card: RefObject<HTMLElement | null>,
  swap: boolean,
  focusCard: () => void,
): void {
  const last = useRef<Element | null>(null);
  useEffect(() => {
    const el = card.current;
    if (!el) return;
    const onFocus = (e: FocusEvent): void => {
      last.current = e.target instanceof Element ? e.target : null;
    };
    el.addEventListener('focusin', onFocus);
    return () => el.removeEventListener('focusin', onFocus);
  }, [card]);
  const shown = useRef(swap);
  useEffect(() => {
    if (shown.current === swap) return;
    shown.current = swap;
    const was = last.current;
    if (!was || was.isConnected) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    focusCard();
  }, [swap, focusCard]);
}

/** A new step's words start at their top, however far the last step's were scrolled. */
function useScrollStartsAtTop(body: RefObject<HTMLElement | null>, k: number): void {
  const shown = useRef(k);
  useEffect(() => {
    if (shown.current === k) return;
    shown.current = k;
    body.current?.scrollTo({ top: 0 });
  }, [body, k]);
}

/**
 * What a screen reader hears when the step changes: the card's words, once the playhead has
 * a new target and has kept it for `announceDelayMs` (so a run of presses, or a scrub, is
 * announced once, at its end). The words on screen at load are not announced. The spoken line
 * is emptied again after `announceHoldMs`: the words stand in the card once for a reader who
 * browses it, and the line holds them only while they are being said.
 */
function useAnnouncement(text: string, scrubbing: boolean): string {
  const [said, setSaid] = useState('');
  // The words last spoken, or on screen at load: the same words are not said twice.
  const last = useRef(text);
  useEffect(() => {
    if (scrubbing || text === last.current) return;
    const id = setTimeout(() => {
      last.current = text;
      setSaid(text);
    }, TUTORIAL.announceDelayMs);
    return () => clearTimeout(id);
  }, [text, scrubbing]);
  useEffect(() => {
    if (!said) return;
    const id = setTimeout(() => setSaid(''), TUTORIAL.announceHoldMs);
    return () => clearTimeout(id);
  }, [said]);
  return said;
}

/**
 * The tutorial for one loaded model: the scene fills the screen, "← Garden" top left, and
 * one instruction card: centered at the bottom on a desktop, a sheet across the bottom of a phone
 * held upright, a column at the left of one held sideways. The card holds the step's words and one
 * row of controls with a single main button; the steps are a line along its top edge, and the
 * helpers open in place from "Help". The camera frames the paper in what the card leaves free.
 */
/** The opening the player was last loaded for, while that screen is mounted. */
let playerOpenedAt: object | null = null;
atEndOf('page', () => {
  playerOpenedAt = null;
});

function TutorialScreen({ model, scene }: { model: Model; scene: boolean }) {
  usePage();
  const [params] = useSearchParams();
  const n = model.steps.length;
  // Where the paper rests as the model loads, once: the deep link, else the saved step.
  const [opening] = useState(() => {
    const at = openingStep(params.get('step'), model.id, n);
    const linked = openedByLink();
    return {
      ...at,
      toPass: linked ? placeToPass(at, model.id, n) : null,
      // The page the visit begins on, and not at the visitor's own place or a finished model.
      welcome: linked && !arrivedFromThePage() && !at.resumed && !at.finished,
    };
  });
  // The player may still hold another page's model: the screen shows nothing of it. It mounts
  // once the player has this model at its opening step, and so reads its own step from the start.
  const loaded = useSyncExternalStore(usePlayer.subscribe, () => playerOpenedAt === opening);
  // Before the first paint: a page come to in a passage has its card and its scene in one commit.
  useLayoutEffect(() => {
    playerOpenedAt = opening;
    loadPlayer(model, opening.step, {
      firstArrivalLoop: true,
      restOrder: { made: opening.finished },
    });
    loadFinish(model.id, opening.finished, () => burstFrameOf(model));
  }, [model, opening]);
  // The ground until the scene shows, now that the model says where the visit opens.
  const ground = useOpeningGround(
    model.id,
    opening.finished ? 'finished' : openingKind(opening.step, opening.step, false, n),
  );
  return loaded ? (
    <Screen model={model} opening={opening} scene={scene} ground={ground} />
  ) : (
    <TutorialShell id={model.id} ground={ground} />
  );
}

interface ScreenProps {
  model: Model;
  opening: ReturnType<typeof openingStep> & { toPass: number | null; welcome: boolean };
  ground: Ground;
  /** The motions are in: the scene may mount. Until then the card shows the step's words. */
  scene: boolean;
}

function Screen({ model, opening, scene, ground }: ScreenProps) {
  const stage = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const topRow = useRef<HTMLElement>(null);
  const target = usePlayer((s) => s.target);
  const n = model.steps.length;
  const k = useShownStep(n);
  usePassage(model);
  usePassing(model);
  useWayToChooser(model);
  useScrollStartsAtTop(words, k);
  const phase = useFinish((s) => s.phase);
  const finished = phase === 'done';
  // `?rest=1`: the paper rests before the fold named, and the main button says that it is made.
  const before = usePlayer((s) => s.before);
  const moves = useMoves(n);
  const strayClick = useFinishGuard(finished);
  useSaveProgress(model.id, opening.toPass);
  // The note appears after the first paint, so its status line is announced.
  const [note, setNote] = useState<OpeningWords | null>(null);
  useEffect(() => {
    // A finished model needs no note: its card says so, and offers Fold again.
    const { step, finished: whole, welcome } = opening;
    const resumed = opening.resumed && !whole;
    if (!resumed && !welcome) return;
    const text = resumed ? `Resumed at step ${step}` : welcomeOf(model.meta, step);
    const id = requestAnimationFrame(() => setNote({ text, step, resumed }));
    return () => cancelAnimationFrame(id);
  }, [opening, model]);
  const closeNote = useCallback(() => setNote(null), []);
  const dropNote = useCallback((e: { target: EventTarget }) => {
    if (e.target instanceof Element && e.target.closest('button, a, input')) setNote(null);
  }, []);
  // The row's main button: Next, Finish on the last step, or the finished model's way on.
  const nextButton = useRef<HTMLButtonElement>(null);
  const onward = useRef<HTMLAnchorElement>(null);
  const replayButton = useRef<HTMLButtonElement>(null);
  const focusCard = useCallback(() => {
    const next = nextButton.current;
    (next ?? onward.current ?? replayButton.current)?.focus();
  }, []);
  useFocusStaysInCard(card, finished, focusCard);
  // The way to the finished model goes on the last step, which is that model.
  useFocusStaysInCard(card, k === n, focusCard);
  // Arriving from the garden leaves focus on the page: it goes to Next, where the keys work. A
  // page that has just loaded keeps the browser's own.
  useEffect(() => {
    if (arrivedFromThePage() && document.activeElement === document.body) focusCard();
  }, [focusCard]);
  const offered = useOfferedHelpers(model, k);
  const scrubbing = usePlayer((s) => s.scrubbing);
  const sentence = model.steps[k - 1]?.text ?? '';
  const name = nameInSentence(model.id);
  const finishedText = finishedTitleOf(
    nameInSentence(model.id),
    finished ? finishesOf(model.id) : 0,
    siteOf(model.id)?.plural,
  );
  const finishLines = finishLinesOf(model.id);
  const next = nextOf(model.id);
  const asked = useGlimpse((s) => s.asked);
  const glimpse = useGlimpse((s) => s.shown);
  const said = useAnnouncement(
    asked
      ? `The finished ${name}.`
      : finished
        ? [finishedText, ...finishLines, next ? `Next: ${next.title}. ${next.why}` : '']
            .filter(Boolean)
            .join(' ')
        : [`Step ${k} of ${n}.`, sentence, offered.tip ?? ''].filter(Boolean).join(' '),
    scrubbing,
  );
  // The scene's description: what the paper does in the step shown, from the step's operations.
  const descriptions = useMemo(
    () => Array.from({ length: n + 1 }, (_, i) => describeStep(model, name, i)),
    [model, name, n],
  );
  const pictured = scrubbing ? k : target;
  const holdsCard = siteOf(model.id)?.card !== undefined;
  const cardInside = useSampleCard((s) => s.inside);
  const sceneLabel =
    finished || asked
      ? [describeStep(model, name, n, true), finished && holdsCard && cardInside && CARD_WORDS.held]
          .filter(Boolean)
          .join(' ')
      : `Step ${Math.max(1, pictured)} of ${n}. ${descriptions[Math.min(n, Math.max(0, pictured))] ?? ''}`;
  useHelperTogglesFollow(offered);
  const toggles = useHelperToggles();
  // Until the scene draws the finished model: the x-ray goes and comes under the fade.
  const xray = toggles.xray && offered.xray && !glimpse;
  // Help. The visitor's choice stays from step to step: whoever asked for the helpers once wants
  // them at the next hard fold too, and a row that closed by itself would move the paper unasked.
  // A step with no helper has nothing to open, and the choice waits for the next that has.
  const behindHelp = TUTORIAL.helpers === 'help';
  const [helpChosen, setHelpChosen] = useState(false);
  const hasHelpers = !finished && offersAny(offered);
  const helpOpen = hasHelpers && (!behindHelp || helpChosen);
  // A model none of whose steps has a helper shows no Help at all.
  const anyHelpers = useMemo(() => offeredHelpers(model).some(offersAny), [model]);
  // While the steps line is dragged the card keeps its height, so the line stays under the finger
  // on steps whose words are longer or shorter.
  const holdCard = useCallback((held: boolean) => {
    const el = card.current;
    if (!el) return;
    el.style.height = held ? `${el.getBoundingClientRect().height}px` : '';
    el.toggleAttribute('data-held', held);
  }, []);
  const helpId = useId();
  const tierSettled = useTier((t) => t.settled);
  useStepInUrl();
  useCardInset(card, stage, topRow);
  useWholeLines(words);
  const leaveTo = useLeaveTo();
  // To the chooser: Escape, "Fold another".
  const toChooser = useCallback(() => leaveTo(chooseAddress(model.id), model), [leaveTo, model]);
  useTutorialKeys(card, toChooser, offered, moves);
  useCardSwipe(card, moves);
  useScreenAwake();
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    // Development handle for scripts that drive the screen and read its timings.
    Object.assign(window, {
      __tutorial: {
        player: usePlayer,
        helpers: useHelperToggles,
        playhead,
        goTo,
        nudge,
        scrub,
        endScrub,
        finish: { phase: finishPhase, lift: flourishLift, warmth: sunWarmth },
      },
    });
  }, []);
  // The card and its words stay whatever happens to the scene; one line says what did.
  const [sceneFailed, setSceneFailed] = useState<NoticeKind | null>(null);
  const onSceneFail = useCallback((e: unknown) => setSceneFailed(sceneNotice(e)), []);
  const lost = useStage((s) => s.lost);
  const failure: NoticeKind | null = sceneFailed ?? (lost ? 'lost' : null);
  const told = useAfterWait(failure !== null);
  // A move that waits for the motions is a wait like the first: it has the same line.
  const moveWaits = useFinished((s) => s.wanted === model.id);
  const drawn = useStage((s) => s.drew) && tierSettled && !moveWaits;
  return (
    <main className="tutorial" {...ground} data-drawn={drawn || undefined}>
      {/* The page's one heading, for a screen reader's list of headings: the model's name. */}
      <h1 className="visually-hidden">{model.title}</h1>
      <div className="tutorial-stage" ref={stage} role="img" aria-label={sceneLabel}>
        {scene ? (
          <SceneSlot
            view="tutorial"
            model={model}
            xrayStep={xray ? k - 1 : null}
            onFail={onSceneFail}
          />
        ) : null}
      </div>
      {/* Before the top row: after a failure "Try again" is the page's first Tab stop. */}
      {failure && told ? <Notice about={failure} /> : <WaitSign over={drawn && !failure} />}
      <TutorialTop ref={topRow} />
      <ResetViewPill />
      <ResumeToast note={note} onClose={closeNote} onFocusLost={focusCard} />
      {/* Clicking anywhere on the card puts focus in it, where the letter keys work. */}
      <section
        className="tutorial-card"
        ref={card}
        aria-label="Instruction"
        tabIndex={-1}
        // The note has said its piece once the visitor takes up a control of the card.
        onPointerDownCapture={dropNote}
        onClickCapture={dropNote}
      >
        <p className="visually-hidden" aria-live="polite" aria-atomic="true">
          {said}
        </p>
        <div className="tutorial-words" ref={words}>
          {/* Keyed by step, so each step's words come in afresh. */}
          <div className="tutorial-live" key={finished ? 'finished' : k}>
            {finished ? (
              <>
                <p className="tutorial-finished">{finishedText}</p>
                {finishLines.map((line) => (
                  <p className="tutorial-tip" key={line}>
                    {line}
                  </p>
                ))}
                {next ? (
                  <p className="tutorial-tip tutorial-next">
                    Next:{' '}
                    <Link
                      href={next.address}
                      onClick={(e) => {
                        if (!opensHere(e)) return;
                        e.preventDefault();
                        leaveTo(next.address, null);
                      }}
                    >
                      {next.title}
                    </Link>
                    . {next.why}
                  </p>
                ) : null}
              </>
            ) : (
              <>
                <p className="tutorial-step-label">
                  Step {k} of {n}
                </p>
                <p className="tutorial-instruction">{sentence}</p>
                {offered.tip ? <p className="tutorial-tip">{offered.tip}</p> : null}
              </>
            )}
          </div>
          {/* Beside the finished words, not among them: they are read out; this is looked at. */}
          {finished && !failure ? <Keepsake model={model} /> : null}
          {/* Outside the step's own words, so the focus stays on it from step to step. */}
          {finished || k === n || failure ? null : (
            <button
              type="button"
              className="tutorial-glimpse"
              onClick={() => askGlimpse(model, !asked)}
            >
              {asked ? 'Back to the step' : 'See it finished'}
            </button>
          )}
        </div>
        {/* Under the words, not among them: a long finished card scrolls its words on a phone. */}
        {finished && !failure ? (
          <div className="tutorial-extras">
            {holdsCard ? (
              <button
                type="button"
                className="tutorial-picture"
                onClick={() => putCardIn(!cardInside)}
              >
                {cardInside ? CARD_WORDS.takeOut : CARD_WORDS.putIn}
              </button>
            ) : null}
            <SavePicture model={model} />
          </div>
        ) : null}
        <div className="tutorial-foot">
          <div className="tutorial-progress">
            <StepLine n={n} onDrag={holdCard} />
          </div>
          <div
            id={helpId}
            className="tutorial-help"
            data-open={helpOpen || undefined}
            inert={!helpOpen}
          >
            <div>{finished ? null : <HelperControls offered={offered} model={model} k={k} />}</div>
          </div>
          <div className="tutorial-bar">
            <button
              type="button"
              className="ctl-round"
              aria-label="Previous step"
              aria-keyshortcuts="ArrowLeft PageUp"
              aria-disabled={target < 1}
              onClick={moves.back}
            >
              <Sign d={SIGNS.previous} />
            </button>
            {finished ? (
              <div
                className="tutorial-ways"
                role="group"
                aria-label="Finished"
                onClickCapture={strayClick}
              >
                <button type="button" className="ctl-quiet" onClick={() => goTo(0)}>
                  Fold again
                </button>
                <Link
                  ref={onward}
                  href={chooseAddress(model.id)}
                  className="ctl-main"
                  onClick={(e) => {
                    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    toChooser();
                  }}
                >
                  Fold another
                </Link>
              </div>
            ) : (
              <>
                <button
                  ref={replayButton}
                  type="button"
                  className="ctl-round"
                  aria-label="Replay step"
                  aria-keyshortcuts="R"
                  title="Replay step"
                  onClick={replay}
                >
                  <Sign d={SIGNS.replay} />
                </button>
                {behindHelp && anyHelpers ? (
                  <button
                    type="button"
                    className="ctl-quiet"
                    aria-expanded={helpOpen}
                    aria-controls={helpId}
                    data-on={toggles.xray || toggles.alt || undefined}
                    disabled={!hasHelpers}
                    onClick={() => {
                      // The helpers are for the step's own paper.
                      askGlimpse(model, false);
                      setHelpChosen(!helpOpen);
                    }}
                  >
                    Help
                  </button>
                ) : null}
                <button
                  ref={nextButton}
                  type="button"
                  className="ctl-main"
                  aria-label={before ? 'Done, next step' : k < n ? 'Next step' : undefined}
                  aria-keyshortcuts="ArrowRight Space PageDown"
                  // Finish waits, pale, until the last fold has played.
                  aria-disabled={k === n && !before && phase !== 'waiting'}
                  // Enter held down clicks again and again: it stops at the last step.
                  onKeyDown={(e) => {
                    if (e.repeat && k === n) e.preventDefault();
                  }}
                  onClick={() => moves.next()}
                >
                  {k < n || before ? (
                    <>
                      {before ? 'Done' : 'Next'}
                      <Sign d={SIGNS.next} />
                    </>
                  ) : (
                    'Finish'
                  )}
                </button>
              </>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}

/** `/fold/:id`: loads the model, then shows its tutorial, or the model folding itself (`?watch`). */
export function Tutorial() {
  const { id } = useParams<'/fold/:id'>();
  const [params] = useSearchParams();
  const watch = params.has(WATCH_PARAM);
  const load = useModel(id ?? '', ({ id: model, steps }) => {
    return !watch && openingStep(params.get('step'), model, steps.length).finished;
  });
  // A finished model that cannot be folded: a step was asked for, and its motions did not come.
  const noMotions = useFinished((s) => s.failed === id);
  const said = useAfterWait(load.status === 'error');
  const ground = useOpeningGround(id ?? '', watch ? 'sheet' : undefined);
  // Come to in a passage, and the model's files did not come: the picture held for this page
  // goes at once, and the page says what happened.
  const bare = load.status === 'missing' || load.status === 'error' || noMotions;
  useLayoutEffect(() => {
    if (bare) callOffPassage();
  }, [bare]);
  if (load.status === 'missing') return <Notice about="noModel" page />;
  if ((load.status === 'error' && said) || noMotions) return <Notice about="model" page />;
  if (load.status === 'error' || !load.model)
    return <TutorialShell id={id ?? ''} ground={ground} />;
  const scene = load.status === 'ready';
  if (watch) return <Watch key={load.model.id} model={load.model} scene={scene} />;
  // Keyed by model, so another model's screen starts afresh (its opening step, its saved place).
  return <TutorialScreen key={load.model.id} model={load.model} scene={scene} />;
}
