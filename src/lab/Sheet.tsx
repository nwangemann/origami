import './lab.css';
import { PerspectiveCamera, View } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { PCFShadowMap } from 'three';
import { framingFor, restFramingFor, settlesOnto } from '../engine/motion/framing.ts';
import { stepDurationMs } from '../engine/motion/timing.ts';
import type { Model } from '../engine/types.ts';
import { catalog } from '../models/index.ts';
import { Gravel, Slab } from '../scene/garden/Garden.tsx';
import { SHEET_RENDERER } from '../scene/renderer.ts';
import { Lights } from '../scene/Stage.tsx';
import { chooseSunFilter } from '../scene/sunFilter.ts';
import { CAMERA, DPR_MAX, SCENE_BACKGROUND, orbitOffset } from '../scene/view.ts';
import { LAB } from './numbers.ts';
import { PaperMesh } from '../scene/paper/PaperMesh.tsx';
import { classOf } from './labFormat.ts';
import { useLabModel } from './useLabModel.ts';

/**
 * What the address asks for: `?model=cup&steps=1-6&frames=8` (steps are 1-based, inclusive);
 */
interface SheetQuery {
  modelId: string;
  first: number;
  last: number;
  frames: number;
}

function readQuery(): SheetQuery {
  const q = new URLSearchParams(window.location.search);
  const [a, b] = (q.get('steps') ?? '1-999').split('-');
  const first = Math.max(1, Number.parseInt(a ?? '1', 10) || 1);
  const last = Math.max(first, Number.parseInt(b ?? a ?? '999', 10) || first);
  const frames = Math.max(1, Number.parseInt(q.get('frames') ?? '', 10) || LAB.sheetFrames);
  return {
    modelId: q.get('model') ?? catalog[0]?.id ?? '',
    first,
    last,
    frames,
  };
}

/** Marks the page ready once the canvas has drawn a few frames (a script waits for the mark). */
function ReadyMark() {
  const n = useRef(0);
  useFrame(() => {
    n.current++;
    if (n.current === LAB.sheetReadyFrames) document.body.dataset.sheetReady = '1';
  });
  return null;
}

interface CellProps {
  model: Model;
  /** 0-based step. */
  j: number;
  /** Playhead value shown. */
  p: number;
  /** Progress through the step, 0..1. */
  f: number;
  durationMs: number;
}

/** One still: the tutorial camera's framing of the step, the paper held at `p`. */
function Cell({ model, j, p, f, durationMs }: CellProps) {
  const pose = useMemo(() => {
    const aspect = LAB.sheetCellW / LAB.sheetCellH;
    const motion = framingFor(model, j + 1, CAMERA.fov, aspect);
    // A still at the end of the step is the resting paper: the tutorial camera settles onto it.
    if (f < 1) return motion;
    const rest = restFramingFor(model, j + 1, CAMERA.fov, aspect);
    return settlesOnto(rest, motion) ? rest : motion;
  }, [model, j, f]);
  const position = useMemo(() => {
    const o = orbitOffset(pose.azimuth, pose.elevation, pose.distance);
    return [pose.target[0] + o[0], pose.target[1] + o[1], pose.target[2] + o[2]] as [
      number,
      number,
      number,
    ];
  }, [pose]);
  const hold = useMemo(() => () => p, [p]);
  const share = useMemo(() => () => p / model.steps.length, [p, model]);
  return (
    <figure className="sheet-cell">
      <View className="sheet-view" style={{ width: LAB.sheetCellW, height: LAB.sheetCellH }}>
        <color attach="background" args={[SCENE_BACKGROUND]} />
        <PerspectiveCamera
          makeDefault
          fov={CAMERA.fov}
          near={CAMERA.near}
          far={CAMERA.far}
          position={position}
          onUpdate={(c) => c.lookAt(pose.target[0], pose.target[1], pose.target[2])}
        />
        <Lights progress={share} />
        <Gravel />
        <Slab />
        <PaperMesh model={model} playhead={hold} />
      </View>
      <figcaption>
        step {j + 1} · t {((f * durationMs) / 1000).toFixed(2)} s · p {p.toFixed(3)}
      </figcaption>
    </figure>
  );
}

function Rows({ model, query }: { model: Model; query: SheetQuery }) {
  const last = Math.min(model.steps.length, query.last);
  const rows = [];
  for (let s = query.first; s <= last; s++) {
    const j = s - 1;
    const step = model.steps[j]!;
    const ms = stepDurationMs(model, j);
    const cells = [];
    for (let i = 0; i < query.frames; i++) {
      const f = query.frames === 1 ? 0.5 : i / (query.frames - 1);
      cells.push(<Cell key={i} model={model} j={j} p={j + f} f={f} durationMs={ms} />);
    }
    rows.push(
      <section key={s} className="sheet-step">
        <h2>
          {s}. {step.text}{' '}
          <small>
            {step.phases.map((ph) => classOf(ph.transition)).join(' · ')} · {(ms / 1000).toFixed(2)}{' '}
            s
          </small>
        </h2>
        <div className="sheet-row">{cells}</div>
      </section>,
    );
  }
  return rows;
}

/**
 * The contact sheet: a grid of stills per step at even moments of the step, each framed by
 * the tutorial camera, all drawn by one canvas through drei `View`.
 */
export function Sheet() {
  const query = useMemo(() => readQuery(), []);
  const { loaded, error } = useLabModel(query.modelId);
  const model = loaded?.model ?? null;
  const width = query.frames * (LAB.sheetCellW + LAB.sheetGap) + LAB.sheetGap;
  return (
    <div className="sheet" style={{ width }}>
      <h1>
        {loaded?.model.title ?? query.modelId} · steps {query.first}–{query.last} · {query.frames}{' '}
        frames
      </h1>
      {error ? <p className="lab-error">{error}</p> : null}
      <div className="sheet-body">
        {model ? <Rows model={model} query={query} /> : null}
        <Canvas
          className="sheet-canvas"
          shadows={{ type: PCFShadowMap }}
          dpr={[1, DPR_MAX]}
          gl={SHEET_RENDERER}
          onCreated={({ gl }) => chooseSunFilter(gl)}
          style={{ pointerEvents: 'none' }}
        >
          <View.Port />
          {model ? <ReadyMark /> : null}
        </Canvas>
      </div>
    </div>
  );
}
