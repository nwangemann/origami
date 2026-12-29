import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type { Group } from 'three';
import type { Model } from '../engine/types.ts';
import { flourishLift } from '../state/finish.ts';
import { holdOwnColor } from '../state/paperColor.ts';
import { shownP } from '../state/passage.ts';
import { layDown } from './layDown.ts';
import { LandingCamera } from './LandingCamera.tsx';
import { LandingClock } from './LandingClock.tsx';
import { PaperMesh } from './paper/lazyPaper.ts';

export { Stage } from './Stage.tsx';

/** The landing's part of the scene: the sequence's clocks, the crane on the slab, and the view. */
export function LandingScene({ model }: { model: Model }) {
  // Come to from the chooser with the crane turned in the hand: it is laid down on the way.
  const paper = useRef<Group>(null);
  // The first page's crane is indigo whatever paper the visitor has chosen: the name beside it and
  // the pictures of it are made for that color.
  useEffect(() => holdOwnColor(), []);
  const held = useRef(false);
  useFrame(() => {
    if (paper.current) layDown(paper.current, model, held);
  }, -2);
  return (
    <>
      <LandingClock model={model} />
      <group ref={paper}>
        <PaperMesh model={model} playhead={shownP} lift={flourishLift} />
      </group>
      <LandingCamera model={model} />
    </>
  );
}
