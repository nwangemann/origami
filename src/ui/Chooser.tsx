import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { Link, useLocation, useSearchParams } from 'wouter';
import type { Model } from '../engine/types.ts';
import { modelHelpers } from '../engine/complexity.ts';
import { menuIds, siteOf } from '../modelSites.ts';
import { CHOOSE_MODEL, chooseAddress, printAddress, routerBase } from '../routes.ts';
import { pictureUrl } from '../pictures/index.ts';
import { CHOOSER, LANDING, PRINT_WORDS, TUTORIAL } from '../design/pages.ts';
import { readyPaper } from '../scene/paper/readyPaper.ts';
import { setCameraInset } from '../state/camera.ts';
import {
  hand,
  holdPaper,
  learnTurn,
  pointAt,
  putPaperDown,
  rememberChoice,
  rememberedChoice,
  turnPaper,
  useChooser,
} from '../state/chooser.ts';
import { idle } from '../state/idle.ts';
import { requestRedraw } from '../state/redraw.ts';
import { useStage } from '../state/stage.ts';
import { atEndOf } from '../state/visit.ts';
import { finishedModels, readAllProgress, savedPlace } from '../state/progress.ts';
import { AboutModel } from './AboutModel.tsx';
import { arrivedFromThePage } from './arrival.ts';
import './chooser.css';
import type { FreePart } from '../stills/choose.ts';
import { landsOn, START_HERE } from './chooserLanding.ts';
import { ChooserStill } from './ChooserStill.tsx';
import { factsOf, lineOf, nameOf } from './chooserWords.ts';
import { coverNow, stepBy, useMenuLayout, watchCover } from './menuLayout.ts';
import { ModelList } from './ModelList.tsx';
import { ModelStrip } from './ModelStrip.tsx';
import { Notice } from './Notice.tsx';
import { PaperChoice } from './PaperChoice.tsx';
import { sceneNotice, type NoticeKind } from './notices.ts';
import { SceneSlot } from './SceneSlot.tsx';
import { WaitSign } from './WaitSign.tsx';
import { opensHere, useLeaveTo, usePaperLeft } from './leaveTo.ts';
import { askForScene } from './scenes.ts';
import { askForTutorial } from './tutorialCode.ts';
import { askForModel, askForScript, finishedNow, loadFinishedModel } from './useModel.ts';
import { usePage } from './usePage.ts';
import { usePassage, usePassing } from './usePassage.ts';
import { useWholeLines } from './useWholeLines.ts';

const IDS = menuIds;

const quiet = (): void => {};

/**
 * Brings a model's finished paper in, once, and puts the model in the chooser's list when it has
 * come: the one asked for and, once the visitor turns to the menu or the paper, the ones beside
 * the one in sight, so that a move to a neighbor finds its paper there.
 */
const asked = new Set<number>();
atEndOf('page', () => asked.clear());
function bring(i: number, failed: (i: number) => void): void {
  const id = IDS[i];
  if (id === undefined || asked.has(i)) return;
  asked.add(i);
  loadFinishedModel(id).then(
    (model) => {
      if (!asked.has(i)) return;
      const models = useChooser.getState().models.slice();
      models[i] = model;
      useChooser.setState((s) => ({ models, opened: s.opened ?? model }));
      requestRedraw();
    },
    () => {
      asked.delete(i);
      failed(i);
    },
  );
}

/** The places of the models beside the one at `i`, the next one first. */
const besides = (i: number): number[] => [i + 1, i - 1].map((k) => (k + IDS.length) % IDS.length);

/** A way into the fold was pressed: the link, the model, and the address it leads to. */
type CommitHandler = (e: MouseEvent<HTMLAnchorElement>, model: Model | null, to: string) => void;

/**
 * The way into the fold: "Fold this", or for a model left part way, where it was left, the way
 * on from there and the way back to the bare sheet.
 */
function Commit({
  id,
  model,
  onCommit,
}: {
  id: string;
  model: Model | null;
  onCommit: CommitHandler;
}) {
  // The way in names the model asked for from the tap on its name. Until its paper has come the
  // number of its steps is not known, and the way in is the plain one.
  const n = model?.steps.length ?? 0;
  const { step, finished } = model ? savedPlace(id, n) : { step: 0, finished: false };
  const fold = `/fold/${id}`;
  if (model && step === n && !finished) {
    // At the last step's words, the model folded: a place kept before the finished view was.
    return (
      <div className="chooser-commit">
        <p className="chooser-left">You folded this one to the last step.</p>
        <Link
          href={`${fold}?step=1`}
          className="ctl-main"
          onClick={(e) => onCommit(e, model, `${fold}?step=1`)}
        >
          Fold again
        </Link>
        <Link
          href={`${fold}?step=${n}`}
          className="ctl-quiet chooser-again"
          onClick={(e) => onCommit(e, model, `${fold}?step=${n}`)}
        >
          Last step
        </Link>
      </div>
    );
  }
  if (step < 1 || finished) {
    return (
      <div className="chooser-commit">
        <Link href={fold} className="ctl-main" onClick={(e) => onCommit(e, model, fold)}>
          Fold this
        </Link>
      </div>
    );
  }
  return (
    <div className="chooser-commit">
      <p className="chooser-left">
        You stopped at step {step} of {n}.
      </p>
      <Link
        href={`${fold}?step=${step}`}
        className="ctl-main"
        onClick={(e) => onCommit(e, model, `${fold}?step=${step}`)}
      >
        Carry on
      </Link>
      <Link
        href={`${fold}?step=1`}
        className="ctl-quiet chooser-again"
        onClick={(e) => onCommit(e, model, `${fold}?step=1`)}
      >
        Start over
      </Link>
    </div>
  );
}

/**
 * The chooser: a finished model on the stone, large, which is picked up and turned by a drag or
 * the arrow keys; the menu that puts another in its place, a list beside the model or a strip over
 * the words; and the model's words with the way into the fold.
 */
export function Chooser() {
  usePage();
  const models = useChooser((s) => s.models);
  const want = useChooser((s) => s.want);
  const shown = useChooser((s) => s.shown);
  const kept = useChooser((s) => s.kept);
  const drew = useStage((s) => s.drew);
  const lost = useStage((s) => s.lost);
  const [failed, setFailed] = useState<NoticeKind | null>(null);
  // A model whose files could not be had: told only while that model is the one asked for.
  const [unread, setUnread] = useState(-1);
  const onSceneFail = useCallback((e: unknown) => setFailed(sceneNotice(e)), []);
  const onLoadFail = useCallback((i: number) => setUnread(i), []);
  const failure: NoticeKind | null =
    failed ?? (lost ? 'lost' : unread === want && models[want] == null ? 'paper' : null);
  // Come to in a passage (Begin, or the way back from a fold): the scene is in sight, with the
  // passage's paper on the stone.
  const came = usePassage();
  const passing = usePassing();
  // Come to from another page of the site without a passage: the page comes through mist.
  const [misted] = useState(arrivedFromThePage);
  // Nothing folded yet on this device: the model to begin with says so.
  const [toStart] = useState(
    () => Object.keys(readAllProgress()).length === 0 && finishedModels().length === 0,
  );
  const [, navigate] = useLocation();
  const leaveTo = useLeaveTo();
  // The address names the model in sight, so a reload, Back and a link open on it. Browsing
  // rewrites the one entry, once the choice has settled; it adds none to the history.
  const [params] = useSearchParams();
  const named = IDS.indexOf(params.get(CHOOSE_MODEL) ?? '');
  const namedOnce = useRef(named);
  const lastNamed = useRef(named);
  const nameInAddress = useCallback((): void => {
    const i = useChooser.getState().want;
    const id = IDS[i];
    if (id === undefined || i === lastNamed.current) return;
    lastNamed.current = i;
    navigate(chooseAddress(id), { replace: true });
  }, [navigate]);
  useEffect(() => {
    // The page's first render is of the store before this page set it: nothing to say yet.
    if (useChooser.getState().want !== want) return;
    if (named !== lastNamed.current) {
      // The address changed by itself (Back, a link): the model in sight follows it.
      lastNamed.current = named;
      if (named >= 0 && named !== want) {
        useChooser.setState({ want: named, kept: -1 });
        requestRedraw();
        return;
      }
    }
    if (want === named) return;
    const settled = window.setTimeout(nameInAddress, CHOOSER.addressAfterMs);
    return () => window.clearTimeout(settled);
  }, [want, named, nameInAddress]);

  useLayoutEffect(() => {
    // The papers that are in already are on the stone in the page's first picture; it opens on
    // the model last in sight here, else where the visitor is, else the first one.
    const opensOn =
      namedOnce.current >= 0
        ? namedOnce.current
        : Math.max(0, IDS.indexOf(rememberedChoice() ?? landsOn() ?? LANDING.firstModelId));
    const inAlready = IDS.map((id) => finishedNow(id) ?? null);
    useChooser.setState({
      models: inAlready,
      opened: inAlready[opensOn] ?? inAlready.find((m) => m) ?? null,
      want: opensOn,
      shown: -1,
      kept: -1,
      staged: [],
    });
  }, []);
  useEffect(() => {
    // The page's first render is of the store before this page set it: not the model to bring.
    if (useChooser.getState().want !== want) return;
    bring(want, onLoadFail);
    const id = IDS[want];
    if (id !== undefined) rememberChoice(id);
  }, [want, onLoadFail]);
  // What the way into a fold needs. The model's page and its scene are asked for as this page
  // opens; the rest once the model in sight stands (below).
  useEffect(() => {
    askForTutorial();
    askForScene('tutorial');
  }, []);
  const inHand = shown >= 0 && drew ? shown : -1;
  // Once "Fold this" is pressed nothing more is asked for: the way in has the line to itself.
  const committed = useRef(false);
  // The first sign that the visitor may go to another model: a mouse over the menu, a press or the
  // focus on it or on the paper. Until then a neighbor's paper is not asked for: a visit that only
  // looks, or folds the model it lands on, does without.
  const roams = useRef(false);
  const onRoam = (): void => {
    if (roams.current) return;
    roams.current = true;
    // At once, to be there by the end of the tap or the stroke. A model that does not stand yet
    // has the line to itself, and its neighbors follow it (below).
    if (inHand >= 0 && !committed.current) for (const k of besides(inHand)) bring(k, quiet);
  };
  useEffect(() => {
    if (inHand < 0) return;
    let live = true;
    // Its motions, for the way into its fold; then, for a visitor who goes from model to model, its
    // neighbors' papers, so that a move to one of them finds it there. Each is asked for when the
    // page next has nothing to do, which on a quiet page is at once: the order is kept, not a
    // distance in time. A neighbor that cannot be had says nothing: it is asked for again, and
    // told, if it is chosen.
    void (async () => {
      await idle();
      if (!live || committed.current) return;
      askForModel(IDS[inHand]!);
      for (const k of besides(inHand)) {
        await idle();
        if (!live || committed.current) return;
        // Else its script alone, a kilobyte: its paper is then one request away.
        if (roams.current) bring(k, quiet);
        else askForScript(IDS[k]!);
      }
      // Then all that the way in would have to make as it sets out, while nothing in the hand waits.
      const model = finishedNow(IDS[inHand]!);
      const gone = (): boolean => !live || committed.current;
      const calm = async (): Promise<void> => {
        do await idle();
        while (hand.held && !gone());
      };
      if (!model) return;
      await readyPaper(model, gone, calm).catch(quiet);
      await calm();
      if (!gone()) modelHelpers(model);
    })();
    return () => {
      live = false;
    };
  }, [inHand]);
  // The paper in the hand: turned, lifted or not yet at its place, it is laid down on the way. From
  // here it opens into its own sheet, or, the garden's own, lies as it is while the eye goes home.
  usePaperLeft({
    paper: () => {
      const s = useChooser.getState();
      const model = s.models[s.shown];
      if (!model || failed) return null;
      const place = hand.placeOf === model ? hand.place : undefined;
      return { model, fromP: model.steps.length, place };
    },
    words: '.chooser-names, .chooser-foot',
    back: ['landing'],
  });
  const onCommit: CommitHandler = (e, model, to) => {
    if (!opensHere(e)) return;
    e.preventDefault();
    committed.current = true;
    // Back from the fold finds the model it was left with.
    nameInAddress();
    leaveTo(to, model);
  };
  const stands = shown >= 0 && drew;

  // The menu and the words cover the picture's edges: the model is fitted into what they leave.
  const layout = useMenuLayout();
  const names = useRef<HTMLElement>(null);
  const foot = useRef<HTMLElement>(null);
  const sentence = useRef<HTMLDivElement>(null);
  useWholeLines(sentence);
  const stage = useRef<HTMLDivElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const [free, setFree] = useState<FreePart | null>(null);
  const [hintRoom] = useState(() => !useChooser.getState().knowsTurn);
  useLayoutEffect(() => {
    const row = names.current;
    const below = foot.current;
    const box = stage.current;
    if (!row || !below || !box) return;
    const measure = (): void => {
      const s = box.getBoundingClientRect();
      const r = row.getBoundingClientRect();
      const f = below.getBoundingClientRect();
      // What stands nearer the picture's left edge than its right covers that side, though it may
      // reach past the middle where the text is large; all else covers its foot. The sheet of all
      // the models covers the words, and never the model.
      const cover = coverNow();
      let { bottom, left } = cover;
      for (const rect of [r, f]) {
        const atLeft = s.right - rect.right - (rect.left - s.left) > 1;
        if (atLeft) left = Math.max(left, rect.right - s.left);
        else bottom = Math.max(bottom, s.bottom - rect.top);
      }
      // What lies over the picture apart from the model keeps to the same free part.
      const page = box.parentElement;
      page?.style.setProperty('--free-bottom', `${bottom}px`);
      page?.style.setProperty('--free-left', `${left}px`);
      // The hint lies at the foot of the free part, and the model keeps clear of it.
      const h = hint.current?.getBoundingClientRect();
      const under = h ? Math.max(0, s.bottom - bottom - h.bottom) : 0;
      const inset = { top: 0, bottom: h ? s.bottom - h.top + under : bottom, left, right: 0 };
      setCameraInset(inset);
      setFree({ ...inset, width: s.width, height: s.height });
    };
    measure();
    watchCover(measure);
    const watch = new ResizeObserver(measure);
    watch.observe(row);
    watch.observe(below);
    watch.observe(box);
    return () => {
      watch.disconnect();
      watchCover(null);
    };
  }, []);
  // Come to from another page of the site: focus goes to the way into the fold, not to the page.
  const standing = models[want] != null;
  useEffect(() => {
    if (!standing || !arrivedFromThePage() || document.activeElement !== document.body) return;
    foot.current?.querySelector<HTMLElement>('.ctl-main')?.focus({ preventScroll: true });
  }, [standing]);
  // What a screen reader is told: the model that a name or a key put on the stone, and a turn.
  const [said, setSaid] = useState('');
  const say = (words: string): void =>
    // The same words twice are told twice: a no-break space makes them new.
    setSaid((was) => (was === words ? `${words}\u00a0` : words));

  // With `keep` the model is only looked at, and that one is given back after it.
  const choose = (i: number, keep = -1): void => {
    const to = (i + IDS.length) % IDS.length;
    const same = to === useChooser.getState().want;
    useChooser.setState({ want: to, kept: keep === to ? -1 : keep });
    if (same) return;
    requestRedraw();
    say(`${nameOf(IDS[to] ?? '')}. ${to + 1} of ${IDS.length}.`);
  };
  // The canvas is another tree's (the scene kept above the pages): its events reach this element
  // through the document only, so they are listened for there.
  const onPress = useEffectEvent(onRoam);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    let drag: { id: number; x: number; y: number } | null = null;
    // Where the press began, and when: a quick stroke sideways is a swipe.
    let began = { x: 0, y: 0, at: 0 };
    const down = (e: globalThis.PointerEvent): void => {
      if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      began = { x: e.clientX, y: e.clientY, at: e.timeStamp };
      el.setPointerCapture(e.pointerId);
      onPress();
      holdPaper(true);
    };
    const move = (e: globalThis.PointerEvent): void => {
      if (drag?.id === e.pointerId) {
        turnPaper((e.clientX - drag.x) * CHOOSER.dragDeg, (e.clientY - drag.y) * CHOOSER.dragDeg);
        drag.x = e.clientX;
        drag.y = e.clientY;
        // A stroke that may yet be a swipe has not turned the model.
        if (e.pointerType === 'mouse' || e.timeStamp - began.at > CHOOSER.flickMs) learnTurn();
      } else if (e.pointerType === 'mouse') {
        const box = el.getBoundingClientRect();
        pointAt(e.clientX - box.left, e.clientY - box.top);
      }
    };
    const up = (e: globalThis.PointerEvent): void => {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      holdPaper(false);
      if (e.type !== 'pointerup' || e.pointerType === 'mouse') return;
      // Along the strip a quick stroke sideways goes to the neighbor; any other turned the paper.
      const dx = e.clientX - began.x;
      const dy = e.clientY - began.y;
      const { flickMs, flickPx, flickSlope } = CHOOSER;
      const quick = e.timeStamp - began.at <= flickMs;
      if (quick && Math.abs(dx) >= flickPx && Math.abs(dx) >= flickSlope * Math.abs(dy)) {
        if (stepBy(dx < 0 ? 1 : -1)) {
          putPaperDown();
          return;
        }
      }
      if (Math.hypot(dx, dy) > TUTORIAL.dragThresholdPx) learnTurn();
    };
    const leave = (): void => pointAt(null, 0);
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('pointerleave', leave);
      holdPaper(false);
    };
  }, []);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const by = CHOOSER.keyDeg;
    if (e.key.startsWith('Arrow')) learnTurn();
    if (e.key === 'ArrowLeft') {
      turnPaper(-by, 0);
      say('Turned left.');
    } else if (e.key === 'ArrowRight') {
      turnPaper(by, 0);
      say('Turned right.');
    } else if (e.key === 'ArrowUp') {
      turnPaper(0, -by);
      say('Tipped back.');
    } else if (e.key === 'ArrowDown') {
      turnPaper(0, by);
      say('Tipped forward.');
    } else if (e.key === 'Home' || e.key === 'Escape') {
      putPaperDown();
      say('Put down.');
    } else if (e.key === 'PageDown') choose(useChooser.getState().want + 1);
    else if (e.key === 'PageUp') choose(useChooser.getState().want - 1);
    else return;
    e.preventDefault();
  };

  // The model the visit of the scene opens on stays the one it was: another, come since, would
  // be asked for as a new visit, and the scene would begin again.
  const first = useChooser((s) => s.opened);
  const knowsTurn = useChooser((s) => s.knowsTurn);
  // Without the scene the page still chooses: the name asked for is the model in sight.
  // The name, the words and the way in are the model asked for, at once from the tap on its name:
  // they never name one model while the menu marks another. The paper may follow.
  const wantId = IDS[want] ?? '';
  const inSight = models[want] ?? null;
  const site = siteOf(wantId);
  const title = nameOf(wantId);
  // Until the scene stands, the ground is the still of the model asked for; the scene then fades
  // in over it.
  const [stillId, setStillId] = useState(wantId);
  if (!stands && stillId !== wantId) setStillId(wantId);
  const Menu = layout === 'list' ? ModelList : ModelStrip;
  return (
    <main
      className="chooser"
      data-menu={layout}
      data-passage={came ? '' : undefined}
      data-mist={!came && misted ? '' : undefined}
    >
      {came || failure || !free ? null : (
        <ChooserStill id={stillId} known={!hintRoom} free={free} />
      )}
      <div
        ref={stage}
        className={
          failure
            ? // One picture: with a notice the model's small picture stands alone.
              'chooser-stage'
            : came
              ? 'chooser-stage is-shown is-handed'
              : drew && shown >= 0
                ? 'chooser-stage is-shown'
                : 'chooser-stage'
        }
        role="application"
        aria-roledescription="Paper model"
        aria-label={`${title}, finished. Arrow keys turn it; Home puts it down.`}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onFocus={onRoam}
      >
        {first ? <SceneSlot view="chooser" model={first} onFail={onSceneFail} /> : null}
      </div>
      {failure ? (
        <div className="chooser-without">
          <div className="chooser-notice">
            <Notice about={failure} />
          </div>
          <img
            key={IDS[want]}
            className="chooser-still"
            src={pictureUrl(IDS[want] ?? '')}
            alt=""
            draggable={false}
          />
        </div>
      ) : (
        <div className="chooser-wait">
          {/* One quiet line while the paper asked for, or the scene, is on its way; after a long
              wait it offers to try again. */}
          <WaitSign over={drew && models[want] != null} />
        </div>
      )}
      {hintRoom ? (
        // Its room is kept for the whole visit, so the paper does not move when it goes.
        <p
          ref={hint}
          className="chooser-hint"
          hidden={failure !== null || !stands || passing || knowsTurn}
        >
          Drag to pick it up and turn it over.
        </p>
      ) : null}
      <p className="visually-hidden" role="status">
        {said}
      </p>
      <div className="chooser-both">
        <nav
          ref={names}
          className="chooser-names"
          data-menu={layout}
          aria-label="Models"
          onPointerEnter={onRoam}
          onFocus={onRoam}
        >
          <Menu
            wantId={wantId}
            choose={(id) => choose(IDS.indexOf(id))}
            look={(id) => {
              const s = useChooser.getState();
              choose(IDS.indexOf(id), s.kept < 0 ? s.want : s.kept);
            }}
            keptId={kept < 0 ? null : (IDS[kept] ?? null)}
            startId={toStart ? START_HERE : null}
          />
        </nav>
        <section
          ref={foot}
          className="chooser-foot"
          data-menu={layout}
          aria-labelledby="chooser-title"
        >
          <div ref={sentence} className="chooser-words">
            <div>
              <p className="chooser-facts">
                {site
                  ? factsOf(site.meta, inSight?.steps.length, toStart && wantId === START_HERE)
                  : '\u00a0'}
              </p>
              <div className="chooser-name">
                <h1 id="chooser-title" className="chooser-title">
                  {title}
                </h1>
                {site ? (
                  <span className="chooser-more">
                    <AboutModel id={wantId} title={title} />
                    {/* A page of its own, loaded afresh: the scene and this visit end with it. */}
                    {inSight ? (
                      <a
                        className="ctl-quiet chooser-about"
                        href={routerBase(import.meta.env.BASE_URL) + printAddress(wantId)}
                        aria-label={PRINT_WORDS.wayInFull}
                      >
                        {PRINT_WORDS.way}
                      </a>
                    ) : null}
                  </span>
                ) : null}
              </div>
              <p className="chooser-line">{site ? lineOf(site) : '\u00a0'}</p>
            </div>
          </div>
          <div className="chooser-ways">
            <PaperChoice id={wantId} />
            <Commit id={wantId} model={inSight} onCommit={onCommit} />
          </div>
        </section>
      </div>
    </main>
  );
}
