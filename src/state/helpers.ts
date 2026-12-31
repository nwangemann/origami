// The tutorial's helper toggles: x-ray and the other angle. The card sets them;
// the paper and the camera director read them (the director once per frame, with `getState`).
import { create } from 'zustand';

export interface HelperToggles {
  /** Layers the step does not move turn translucent, so the moving ones show through. */
  xray: boolean;
  /** The camera shows the step from its second view. */
  alt: boolean;
}

export const useHelperToggles = create<HelperToggles>(() => ({ xray: false, alt: false }));

export const setXray = (on: boolean): void => useHelperToggles.setState({ xray: on });
export const setAltAngle = (on: boolean): void => useHelperToggles.setState({ alt: on });
