// Which scene the page in sight wants. The canvas lies above the routes (`src/ui/SceneRoot.tsx`)
// and outlives the pages; a page says here what it shows, and takes it back as it leaves. Every
// ask has a number of its own, a visit: the scene starts afresh for each, and nothing of an
// earlier visit draws, moves the player or reports a failure once it is over. What a view or a visit
// left behind starts afresh here (`visit.ts`).
import { create } from 'zustand';
import type { Model } from '../engine/types.ts';
import { endOf } from './visit.ts';

export type SceneView = 'landing' | 'tutorial' | 'chooser';

export interface SceneRequest {
  visit: number;
  view: SceneView;
  /** The model on the stone; for the chooser, the one the visit opens on. */
  model: Model;
  /** The step (0-based) drawn in x-ray, or null. */
  xrayStep: number | null;
  /** Told once when the scene cannot be loaded or drawn. */
  onFail: (error: unknown) => void;
  /**
   * The page that asked has left in a passage (`passage.ts`): the visit goes on, its scene still
   * drawn, until the page come to takes it over.
   */
  passing?: boolean;
}

export const useScene = create<{ request: SceneRequest | null }>(() => ({ request: null }));

let visits = 0;

/** A page asks for its scene; the answer is the visit's number. */
export function askScene(ask: Omit<SceneRequest, 'visit'>): number {
  visits++;
  endOf('view', 'visit');
  useScene.setState({ request: { ...ask, visit: visits } });
  return visits;
}

/**
 * The page leaves in a passage: its visit is kept, and drawn, for the page that comes. One that
 * nobody takes over ends by itself.
 */
export function passScene(visit: number, giveUpMs: number): void {
  const { request } = useScene.getState();
  if (request?.visit !== visit) return;
  useScene.setState({ request: { ...request, passing: true, onFail: () => {} } });
  setTimeout(() => {
    const now = useScene.getState().request;
    if (now?.visit === visit && now.passing) leaveScene(visit);
  }, giveUpMs);
}

/**
 * The page that comes takes over a visit left in a passage: the same canvas, garden and paper,
 * now with this page's view. Null when there is none to take.
 */
export function takeScene(ask: Omit<SceneRequest, 'visit'>): number | null {
  const { request } = useScene.getState();
  if (!request?.passing) return null;
  // Handed on: the view is another, the visit is the same.
  endOf('view');
  useScene.setState({ request: { ...ask, visit: request.visit } });
  return request.visit;
}

/** The step drawn in x-ray changed. */
export function setSceneXray(visit: number, xrayStep: number | null): void {
  const { request } = useScene.getState();
  if (request?.visit !== visit || request.xrayStep === xrayStep) return;
  useScene.setState({ request: { ...request, xrayStep } });
}

/** The page leaves: from this moment the scene draws no frame until another page asks. */
export function leaveScene(visit: number): void {
  if (useScene.getState().request?.visit !== visit) return;
  useScene.setState({ request: null });
  endOf('view', 'visit');
}
