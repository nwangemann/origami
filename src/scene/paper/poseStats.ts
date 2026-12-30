// Timing of the paper update, for the lab's performance readout: the pose,
// the normals and the upload marks, measured each frame the pose changes, in development only.

export interface PoseStats {
  /** Frames measured since the last reset. */
  frames: number;
  /** Sum and worst of `poseAt` alone, ms. */
  poseMs: number;
  poseMaxMs: number;
  /** Sum and worst of the whole update (pose, normals, bounds, upload marks), ms. */
  updateMs: number;
  updateMaxMs: number;
}

export const poseStats: PoseStats = {
  frames: 0,
  poseMs: 0,
  poseMaxMs: 0,
  updateMs: 0,
  updateMaxMs: 0,
};

export function resetPoseStats(s: PoseStats): void {
  s.frames = 0;
  s.poseMs = 0;
  s.poseMaxMs = 0;
  s.updateMs = 0;
  s.updateMaxMs = 0;
}

export function recordPose(s: PoseStats, poseMs: number, updateMs: number): void {
  s.frames++;
  s.poseMs += poseMs;
  s.poseMaxMs = Math.max(s.poseMaxMs, poseMs);
  s.updateMs += updateMs;
  s.updateMaxMs = Math.max(s.updateMaxMs, updateMs);
}
