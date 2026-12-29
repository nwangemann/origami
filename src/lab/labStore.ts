// The lab's own view state: which overlays are on, loop, the picked model and the panel.
import { create } from 'zustand';
import { LAB } from './numbers.ts';
import { NO_DEBUG, type DebugView } from './debugView.ts';
import { catalog } from '../models/index.ts';

export type LabTab = 'steps' | 'metrics' | 'pattern' | 'check';

export interface LabViewState {
  view: DebugView;
  /** Play the current step again and again. */
  loop: boolean;
  /** The side panel (wide) or the drawer (narrow) is open. */
  open: boolean;
  tab: LabTab;
  modelId: string;
}

export const useLabView = create<LabViewState>(() => ({
  view: NO_DEBUG,
  loop: false,
  open:
    typeof matchMedia === 'function' ? matchMedia(`(min-width: ${LAB.narrowPx}px)`).matches : true,
  tab: 'steps',
  modelId: catalog[0]?.id ?? '',
}));

export function toggleView(key: keyof DebugView): void {
  const { view } = useLabView.getState();
  useLabView.setState({ view: { ...view, [key]: !view[key] } });
}

export const setLoop = (loop: boolean): void => useLabView.setState({ loop });
export const setOpen = (open: boolean): void => useLabView.setState({ open });
export const setTab = (tab: LabTab): void => useLabView.setState({ tab });
export const setModelId = (modelId: string): void => useLabView.setState({ modelId });
