import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'wouter';
import { WATCH, WATCH_WORDS } from '../design/pages.ts';
import { atRest } from '../engine/motion/playhead.ts';
import type { Model } from '../engine/types.ts';
import { chooseAddress } from '../routes.ts';
import { ResetViewPill } from '../scene/ResetViewPill.tsx';
import { askFinish, loadFinish, useFinish } from '../state/finish.ts';
import { burstFrameOf } from '../state/garden.ts';
import { goTo, jump, loadPlayer, playhead, usePlayer } from '../state/player.ts';
import { reducedMotion } from '../state/reducedMotion.ts';
import { useStage } from '../state/stage.ts';
import { useTier } from '../state/tier.ts';
import { atEndOf } from '../state/visit.ts';
import { useOpeningGround } from '../stills/index.ts';
import { nameInSentence } from './chooserWords.ts';
import { describeStep } from './describe.ts';
import { opensHere, useLeaveTo } from './leaveTo.ts';
import { Notice } from './Notice.tsx';
import { sceneNotice, type NoticeKind } from './notices.ts';
import { SceneSlot } from './SceneSlot.tsx';
import { TutorialShell } from './TutorialShell.tsx';
import { useCardInset } from './useCardInset.ts';
import { usePage } from './usePage.ts';
import { usePassage, usePassing } from './usePassage.ts';
import { useScreenAwake } from './useScreenAwake.ts';
import { useWayToChooser } from './useWayToChooser.ts';
import { useAfterWait } from './waitSign.ts';
import { WaitSign } from './WaitSign.tsx';

/**
 * Plays every step in turn while `on`: each time the paper has lain still for a moment the next
 * fold begins, and after the last the model's finish. With reduced motion the paper changes from
 * step to step under the camera's cross-fade and never moves.
 */
function useStepsInTurn(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    let timer = 0;
    const onward = (): void => {
      timer = 0;
      const { p } = playhead();
      const { n } = usePlayer.getState();
      if (p >= n) askFinish();
      else if (reducedMotion()) jump(p + 1);
      else goTo(p + 1);
      look();
    };
    const look = (): void => {
      const { n } = usePlayer.getState();
      const { phase } = useFinish.getState();
      const lies = atRest(playhead()) && (playhead().p < n || phase === 'waiting');
      if (!lies || timer !== 0) return;
      timer = window.setTimeout(onward, reducedMotion() ? WATCH.stillMs : WATCH.restMs);
    };
    look();
    const stops = [usePlayer.subscribe(look), useFinish.subscribe(look)];
    return () => {
      window.clearTimeout(timer);
      for (const stop of stops) stop();
    };
  }, [on]);
}

/** The model the player was last loaded with here, while the page is up. */
let playerHas: Model | null = null;
atEndOf('page', () => {
  playerHas = null;
});

/**
 * `/fold/:id?watch`: the model folds itself from the bare sheet to its finish, with no words and
 * two small controls: one leads to the model in the chooser, one holds the paper after the fold in
 * play. The visitor's saved place is neither
 * read nor changed.
 */
export function Watch({ model, scene }: { model: Model; scene: boolean }) {
  usePage();
  // The player may still hold another page's model: nothing of it is shown.
  const loaded = useSyncExternalStore(usePlayer.subscribe, () => playerHas === model);
  useLayoutEffect(() => {
    playerHas = model;
    loadPlayer(model);
    loadFinish(model.id, false, () => burstFrameOf(model));
  }, [model]);
  const ground = useOpeningGround(model.id, 'sheet');
  return loaded ? (
    <Screen model={model} scene={scene} ground={ground} />
  ) : (
    <TutorialShell id={model.id} ground={ground} />
  );
}

interface ScreenProps {
  model: Model;
  scene: boolean;
  ground: ReturnType<typeof useOpeningGround>;
}

function Screen({ model, scene, ground }: ScreenProps) {
  const stage = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLElement>(null);
  const noTopRow = useRef<HTMLElement>(null);
  usePassage(model);
  const passing = usePassing(model);
  useWayToChooser(model);
  useCardInset(foot, stage, noTopRow);
  useScreenAwake();
  const [sceneFailed, setSceneFailed] = useState<NoticeKind | null>(null);
  const lost = useStage((s) => s.lost);
  const failure: NoticeKind | null = sceneFailed ?? (lost ? 'lost' : null);
  const told = useAfterWait(failure !== null);
  const tierSettled = useTier((t) => t.settled);
  const drawn = useStage((s) => s.drew) && tierSettled;
  // Paused: the fold in play comes to its end, and the paper then lies as it is.
  const [paused, setPaused] = useState(false);
  useStepsInTurn(drawn && !passing && !failure && !paused);

  const leaveTo = useLeaveTo();
  const address = chooseAddress(model.id);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !e.repeat && !e.defaultPrevented) leaveTo(address, model);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [leaveTo, address, model]);

  const n = model.steps.length;
  const target = usePlayer((s) => s.target);
  const finished = useFinish((s) => s.phase === 'done');
  const label = useMemo(() => {
    const what = describeStep(model, nameInSentence(model.id), target, finished);
    return finished ? what : `Step ${Math.max(1, target)} of ${n}. ${what}`;
  }, [model, target, finished, n]);
  return (
    <main className="tutorial" {...ground} data-drawn={drawn || undefined}>
      <h1 className="visually-hidden">{model.title}</h1>
      <div className="tutorial-stage" ref={stage} role="img" aria-label={label}>
        {scene ? (
          <SceneSlot
            view="tutorial"
            model={model}
            xrayStep={null}
            onFail={(e) => setSceneFailed(sceneNotice(e))}
          />
        ) : null}
      </div>
      {failure && told ? <Notice about={failure} /> : <WaitSign over={drawn && !failure} />}
      <ResetViewPill />
      <nav className="watch-foot" ref={foot} aria-label={WATCH_WORDS.way}>
        <Link
          href={address}
          className="tutorial-link"
          onClick={(e) => {
            if (!opensHere(e)) return;
            e.preventDefault();
            leaveTo(address, model);
          }}
        >
          {finished ? WATCH_WORDS.done : WATCH_WORDS.stop}
        </Link>
        {finished ? null : (
          <button type="button" className="tutorial-link" onClick={() => setPaused((was) => !was)}>
            {paused ? WATCH_WORDS.goOn : WATCH_WORDS.pause}
          </button>
        )}
      </nav>
    </main>
  );
}
