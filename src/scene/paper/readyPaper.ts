// What a finished paper needs before it can move, made ready while it lies still: its motions, its
// first pose, the bloom a passage opens it in and its shade. Left to the frame that first wants
// them they take over a tenth of a second for the crane, in which nothing is drawn.
import type { Model } from '../../engine/types.ts';
import { ensureBloom } from '../../state/bloom.ts';
import { bringTheRest } from '../../state/finished.ts';
import { idle } from '../../state/idle.ts';
import { ensureOpenness, opennessOf, opennessState, riseFile } from '../../state/openness.ts';
import { paperBloomOf, poseAhead } from './sharedMesh.ts';

/**
 * Makes `model` ready to move, a piece at a time, each after a `pause`, until `gone` says that it
 * is no longer wanted. Rejects when its motions cannot be had.
 */
export async function readyPaper(
  model: Model,
  gone: () => boolean,
  pause: () => Promise<void> = idle,
): Promise<void> {
  await pause();
  if (gone()) return;
  await bringTheRest(model);
  await pause();
  if (gone()) return;
  // The file holds what the first pose of a model that opens into a shape would work out.
  await riseFile(model).soon();
  if (gone()) return;
  poseAhead(model);
  await ensureBloom(model);
  await pause();
  if (gone()) return;
  paperBloomOf(model);
  await ensureOpenness(model);
  const open = opennessOf(model);
  if (!open) return;
  for (let k = 0; k < model.states.length; k++) {
    await pause();
    if (gone()) return;
    opennessState(open, k);
  }
}
