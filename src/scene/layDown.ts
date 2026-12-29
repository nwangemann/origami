import { Quaternion, Vector3, type Group } from 'three';
import type { Model } from '../engine/types.ts';
import { passageHeld, passageOf, passagePlace } from '../state/passage.ts';

const turn = new Quaternion();
const rest = new Quaternion();
const middle = new Vector3();

/**
 * A paper that came in a passage held off its place (turned in the hand, lifted) is laid down as
 * the passage runs: called each frame for the group the paper is in. `held` remembers, between
 * frames, that the group is off its place.
 */
export function layDown(group: Group, model: Model, held: { current: boolean }): void {
  const place = passageOf(model) ? passagePlace() : null;
  const k = place ? passageHeld() : 0;
  if (!place || k === 0) {
    if (held.current) {
      group.quaternion.identity();
      group.position.set(0, 0, 0);
      held.current = false;
    }
    return;
  }
  turn.set(...place.q);
  group.quaternion.copy(rest.identity()).slerp(turn, k);
  middle.set(...place.center).applyQuaternion(group.quaternion);
  group.position.set(
    place.center[0] - middle.x + place.off[0] * k,
    place.center[1] - middle.y + place.off[1] * k,
    place.center[2] - middle.z + place.off[2] * k,
  );
  held.current = true;
}
