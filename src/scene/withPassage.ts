// A view that can be come to in a passage (`src/state/passage.ts`). The eye starts from where the
// last page left it and goes to the view's own place, it stands back for the paper on the way
// (`paperRoom.ts`), and where it is becomes the place the next passage starts from.
import type { CameraPose } from '../engine/motion/framing.ts';
import type { Model } from '../engine/types.ts';
import { passageEye, passageOf, takeAnyPassage } from '../state/passage.ts';
import { keepDrawing } from '../state/redraw.ts';
import { clonePose, copyPose, lerpPose } from './cameraMath.ts';
import { eye, lookFrom, type CameraView, type ViewFrame } from './cameraViews.ts';
import { seenFrom } from './eyeNow.ts';
import { givesRoom, makeRoom } from './paperRoom.ts';

/**
 * Takes the passage of `model`, ending on the playhead `toP`: the pose the eye comes from while it
 * runs, else null. Only a view's first call can take one, so a view that is left takes none back.
 */
export type TakePassage = (model: Model, toP: number) => CameraPose | null;

export interface PosedView {
  /** The view's own pose for this frame, which is changed; null where the view keeps the eye. */
  aim(frame: ViewFrame, take: TakePassage): CameraPose | null;
  /** The view brings the eye from the pose it was handed to its own by itself. */
  glides?: boolean;
  /** Puts the eye at the pose, where that takes more than looking from it. */
  put?(pose: CameraPose): void;
  settle?(frame: ViewFrame): void;
}

export function withPassage(view: PosedView): CameraView {
  let taken: { model: Model; from: CameraPose | null } | null = null;
  /** Where the eye comes from, until the passage is over. */
  const comesFrom = (): CameraPose | null => {
    if (taken?.from && !passageOf(taken.model)) taken.from = null;
    return taken?.from ?? null;
  };
  const take: TakePassage = (model, toP) => {
    if (!taken) {
      const from = takeAnyPassage(model, toP);
      taken = { model, from: from && clonePose(from) };
    }
    return comesFrom();
  };
  const put = view.put ?? lookFrom;
  return {
    aim(frame) {
      const pose = view.aim(frame, take);
      if (!pose) return;
      const from = comesFrom();
      if (from && !view.glides) lerpPose(from, pose, passageEye(), pose);
      if (from || givesRoom()) {
        makeRoom(pose, eye.fov, frame.size);
        keepDrawing();
      }
      put(pose);
      copyPose(seenFrom, pose);
    },
    settle: (frame) => view.settle?.(frame),
  };
}
