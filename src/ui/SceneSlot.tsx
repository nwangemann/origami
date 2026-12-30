import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Model } from '../engine/types.ts';
import { PASSAGE } from '../design/pages.ts';
import { passageOf } from '../state/passage.ts';
import {
  askScene,
  leaveScene,
  passScene,
  setSceneXray,
  takeScene,
  useScene,
  type SceneView,
} from '../state/scene.ts';
import { holdScene, sceneHost, shelveScene } from './sceneHost.ts';

interface SceneSlotProps {
  view: SceneView;
  model: Model;
  /** The step (0-based) drawn in x-ray, or null. */
  xrayStep?: number | null;
  /** Told once when the scene cannot be loaded or drawn; the page says so. */
  onFail: (error: unknown) => void;
}

/**
 * Where a page's stage takes in the scene. The scene is asked for in an effect after the page has
 * mounted, never in the render that mounts it. It is given up as the page is taken out of the
 * document, in the same commit, so the next frame no longer knows this page.
 */
export function SceneSlot({ view, model, xrayStep = null, onFail }: SceneSlotProps) {
  const slot = useRef<HTMLDivElement>(null);
  const visit = useRef(0);
  const xray = useRef(xrayStep);
  const ask = useRef({ view, model, onFail });
  useLayoutEffect(() => {
    ask.current = { view, model, onFail };
  });
  useLayoutEffect(() => {
    const el = slot.current;
    const scene = sceneHost();
    el?.append(scene);
    // A visit left in a passage is taken over here, before anything is painted.
    const taken = passageOf() ? takeScene({ ...ask.current, xrayStep: xray.current }) : null;
    if (taken !== null) visit.current = taken;
    return () => {
      // Left in a passage: the visit and its picture stay for the page that comes.
      if (passageOf() && visit.current !== 0) {
        passScene(visit.current, PASSAGE.giveUpMs);
        if (scene.parentNode === el) holdScene();
        return;
      }
      leaveScene(visit.current);
      // Another page may have taken it already.
      if (scene.parentNode === el) shelveScene();
    };
  }, []);
  useLayoutEffect(() => {
    xray.current = xrayStep;
    setSceneXray(visit.current, xrayStep);
  }, [xrayStep]);
  useEffect(() => {
    const { request } = useScene.getState();
    // Taken over as the page mounted: the visit is this page's already.
    if (request?.visit === visit.current && request.view === view && request.model === model) {
      return;
    }
    visit.current = askScene({ view, model, xrayStep: xray.current, onFail });
  }, [view, model, onFail]);
  return <div className="scene-slot" ref={slot} />;
}
