import { useFrame } from '@react-three/fiber';
import { useCallback, useRef, type RefObject } from 'react';
import type { Group } from 'three';
import type { Model } from '../engine/types.ts';
import { flourishLift, tickFinish } from '../state/finish.ts';
import { glimpsed } from '../state/glimpse.ts';
import { hurryTheRest, useFinished, waitsToMove } from '../state/finished.ts';
import { endPassage, passageOf, shownP, tickPassage } from '../state/passage.ts';
import { playhead, tickPlayer, usePlayer } from '../state/player.ts';
import { reducedMotion } from '../state/reducedMotion.ts';
import { layDown } from './layDown.ts';
import { PaperMesh } from './paper/lazyPaper.ts';
import { StepCamera } from './StepCamera.tsx';

export { Stage } from './Stage.tsx';

/**
 * Advances the playhead each frame, before the paper reads it, then the model's finish. A paper
 * that came in a passage held off its place (turned in the hand, lifted) is laid down as it opens;
 * one whose motions are still on their way stays as it is until they have come.
 */
function PlayerClock({ model, paper }: { model: Model; paper: RefObject<Group | null> }) {
  const n = model.steps.length;
  const held = useRef(false);
  useFrame((_, dt) => {
    const waits = waitsToMove(model);
    if (waits && passageOf(model)) {
      const { failed } = useFinished.getState();
      // Without its motions the paper cannot open: the page says so, as for any move.
      if (failed === model.id) endPassage();
      else hurryTheRest(model);
    }
    tickPassage(dt * 1000, !waits);
    // The finished model is shown: the step waits as it is, in the middle of its fold too.
    if (!glimpsed()) tickPlayer(dt, passageOf(model));
    // A last fold that is only shown (`?rest=1`) is no end: no step count matches it.
    const { before } = usePlayer.getState();
    tickFinish(dt, playhead(), before ? 0 : n, reducedMotion());
    const group = paper.current;
    if (!group) return;
    layDown(group, model, held);
  }, -2);
  return null;
}

interface TutorialSceneProps {
  model: Model;
  /** The step (0-based) drawn in x-ray, or null. */
  xrayStep: number | null;
}

/** The tutorial's part of the scene: the clocks, the model on the slab, and the step's view. */
export function TutorialScene({ model, xrayStep }: TutorialSceneProps) {
  const paper = useRef<Group>(null);
  const n = model.steps.length;
  const drawnP = useCallback(() => (glimpsed() && !passageOf() ? n : shownP()), [n]);
  return (
    <>
      <PlayerClock model={model} paper={paper} />
      <group ref={paper}>
        <PaperMesh model={model} playhead={drawnP} xrayStep={xrayStep} lift={flourishLift} />
      </group>
      <StepCamera model={model} />
    </>
  );
}
