import { Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useScene, type SceneView } from '../state/scene.ts';
import { useStage } from '../state/stage.ts';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { sceneHost } from './sceneHost.ts';
import { loadScene, sceneNow, type SceneCode } from './scenes.ts';

/** The scene last put up. */
interface Shown {
  visit: number;
  view: SceneView;
  code: SceneCode;
  /** Counts the canvases: a visit that finds the context lost starts with a new one. */
  canvas: number;
  /** The stone as the visit began with it: a passage keeps it, so it is not made again. */
  washed: boolean;
}

/**
 * The stage and what the page in sight has on it. The first visit mounts the stage; it then stays,
 * and each visit puts its own paper, camera and clocks on it. Between visits it holds the garden
 * alone and draws nothing. The code comes from a chunk, asked for twice; one that cannot be had is
 * thrown here as this renders, for the boundary round it.
 */
function KeptScene() {
  const request = useScene((s) => s.request);
  const [shown, setShown] = useState<Shown | null>(null);
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  const visit = request?.visit;
  const view = request?.view;
  useEffect(() => {
    if (visit === undefined || view === undefined) return;
    let live = true;
    loadScene(view).then(
      (code) => {
        if (!live) return;
        const { lost } = useStage.getState();
        setShown((was) => ({
          visit,
          view,
          code,
          canvas: (was?.canvas ?? 0) + (lost ? 1 : 0),
          washed: was?.visit === visit ? was.washed : code.washed,
        }));
      },
      (error: unknown) => {
        if (live) setFailure({ error });
      },
    );
    return () => {
      live = false;
    };
  }, [visit, view]);
  if (failure) throw failure.error;
  if (!shown) return null;
  const now = request?.visit === shown.visit ? request : null;
  // A visit taken over in a passage has the new page's view in the same commit, if its code is in.
  const code = (now && now.view !== shown.view ? sceneNow(now.view) : null) ?? shown.code;
  const { Stage, Scene, progress } = code;
  const { washed } = shown;
  return (
    <Stage key={shown.canvas} visit={now?.visit ?? null} washed={washed} progress={progress}>
      {now ? <Scene key={now.visit} model={now.model} xrayStep={now.xrayStep} /> : null}
    </Stage>
  );
}

const tellPage = (error: unknown): void => useScene.getState().request?.onFail(error);

/**
 * The one canvas of the site, above the routes, so that going from page to page keeps its WebGL
 * context, its programs and the garden. It is drawn in an element of its own, which the page in
 * sight takes into its stage. A failure ends here and is told to that page; the next visit starts
 * with a new canvas. The canvas suspends its parent while the paper's code loads: the `Suspense`
 * is its own, so that no page is hidden for it.
 */
export function SceneRoot() {
  const visit = useScene((s) => s.request?.visit);
  return createPortal(
    <ErrorBoundary resetKey={String(visit)} fallback={null} onFail={tellPage}>
      <Suspense fallback={null}>
        <KeptScene />
      </Suspense>
    </ErrorBoundary>,
    sceneHost(),
  );
}
