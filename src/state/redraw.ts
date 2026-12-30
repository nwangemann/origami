// Drawing on demand: the scene draws a frame only while something in it moves. Whatever moves
// says so here: per-frame code with `keepDrawing` for as long as it has more to show, and code
// outside the frame (a control, a file that arrived) with `requestRedraw`. A mark asks for the
// next frame itself, at the moment it is made: no later reader has to find it in time, so it
// holds whatever the order of the frame's callbacks and however long the gap between two frames.
// Pure state: nothing here knows the renderer; the scene's keeper (`DrawOnDemand` in
// `src/scene/Stage.tsx`) says how a frame is asked for.

/** How the scene's keeper asks for frames. */
export interface FrameAsker {
  /** From outside the frame: draw, starting the loop if it rests. */
  wake: () => void;
  /** From inside a frame: draw the next one too. */
  next: () => void;
  /** From inside a frame: draw another at the garden's slower pace. */
  gardenNext: () => void;
}

let asker: FrameAsker | null = null;
let activeAt = Number.NEGATIVE_INFINITY;

/** Puts the scene's keeper in; the returned function takes it out, unless another has replaced it. */
export function setFrameAsker(a: FrameAsker): () => void {
  asker = a;
  return () => {
    if (asker === a) asker = null;
  };
}

/** Something outside the frame changed what the scene shows: draw, starting the loop if it rests. */
export function requestRedraw(): void {
  activeAt = performance.now();
  asker?.wake();
}

/** From per-frame code: this is still moving (or is waiting to), so the next frame is needed. */
export function keepDrawing(): void {
  activeAt = performance.now();
  asker?.next();
}

/** From the garden's frame: its petals or its tree are in view and moving. */
export function gardenDrawing(): void {
  asker?.gardenNext();
}

/** When something last moved (ms, `performance.now()`). */
export const lastActivity = (): number => activeAt;

// Presence: someone is at the page, whether or not anything in the scene moved for it (a pointer
// crossing the page, a key). The garden's wind dies down when neither a mark nor a presence is
// recent, and then asks for no more frames; a presence while it sleeps is what wakes it.
let presentAt = Number.NEGATIVE_INFINITY;
let asleep = false;

/** Someone is here: a pointer moved, a key or a button went down, the wheel turned. */
export function notePresence(): void {
  presentAt = performance.now();
  if (asleep) requestRedraw();
}

/** When someone was last seen at the page (ms, `performance.now()`). */
export const lastPresence = (): number => presentAt;

/** From the garden's frame: whether its wind has died down and it asks for no more frames. */
export function gardenAsleep(now: boolean): void {
  asleep = now;
}
