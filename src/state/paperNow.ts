/**
 * The paper as it is drawn this frame: the posed mesh's own vertices (x, y, z in world space,
 * the first `count` numbers of `positions`). The paper mesh writes it after posing; the camera's
 * director reads it to know where the paper is in mid-fold. Null while no paper is mounted.
 */
export const paperNow: { positions: Float32Array | null; count: number } = {
  positions: null,
  count: 0,
};
