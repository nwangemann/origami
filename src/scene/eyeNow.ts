// Where the picture was last seen from, as a pose: the landing's view writes it every frame, a
// step's view while it glides. A passage (`src/state/passage.ts`) starts from it. No three, no
// controls: a page reads it without the scene's code.
import type { CameraPose } from '../engine/motion/framing.ts';

export const seenFrom: CameraPose = { target: [0, 0, 0], azimuth: 0, elevation: 0, distance: 1 };
