import { resetView, useCameraView } from '../state/camera.ts';

/** "Reset view": shown when the visitor has orbited away from the step's view. */
export function ResetViewPill() {
  const off = useCameraView((s) => s.off);
  if (!off) return null;
  return (
    <button type="button" className="reset-view" onClick={resetView}>
      Reset view
    </button>
  );
}
