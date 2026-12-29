import './lab.css';
import { useFrame } from '@react-three/fiber';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { Model } from '../engine/types.ts';
import { LAB } from './numbers.ts';
import { setCameraInset } from '../state/camera.ts';
import { LabPanel } from './LabPanel.tsx';
import { useLabView } from './labStore.ts';
import { tickLoop } from './loop.ts';
import { useFocus } from './useFocus.ts';
import { useLabModel } from './useLabModel.ts';
import { ResetViewPill } from '../scene/ResetViewPill.tsx';
import { poseStats, resetPoseStats } from '../scene/paper/poseStats.ts';
import {
  endScrub,
  goTo,
  jump,
  loadPlayer,
  nudge,
  playhead,
  readP,
  scrub,
  setSpeed,
  togglePlay,
  tickPlayer,
  usePlayer,
} from '../state/player.ts';

/** A model with nothing in it, so the focus hook can run before the real one loads. */
const EMPTY = { steps: [] } as unknown as Model;

const Stage = lazy(() => import('../scene/Stage.tsx').then((m) => ({ default: m.Stage })));
const StepCamera = lazy(() =>
  import('../scene/StepCamera.tsx').then((m) => ({ default: m.StepCamera })),
);
const SolverMesh = lazy(() => import('./SolverMesh.tsx').then((m) => ({ default: m.SolverMesh })));
const PaperDebug = lazy(() => import('./PaperDebug.tsx').then((m) => ({ default: m.PaperDebug })));
const PaperMesh = lazy(() =>
  import('../scene/paper/PaperMesh.tsx').then((m) => ({ default: m.PaperMesh })),
);

/** Advances the playhead each frame, before the paper reads it. */
function PlayerClock() {
  useFrame((_, dt) => {
    tickPlayer(dt);
    tickLoop(dt, useLabView.getState().loop);
  }, -2);
  return null;
}

/** ←/→ move the target one step. */
function useArrowKeys(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowRight') nudge(1);
      else if (e.key === 'ArrowLeft') nudge(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/**
 * Tells the camera how much of the stage the playback controls cover (the side panel already
 * narrows the stage itself), so the paper is framed above them.
 */
function useControlsInset(ready: boolean): void {
  useEffect(() => {
    if (!ready) return;
    const measure = (): void => {
      const stage = document.querySelector('.lab-stage')?.getBoundingClientRect();
      const bar = document.querySelector('.lab-bottom');
      const box = bar?.getBoundingClientRect();
      const controls =
        box && box.height > 0
          ? box
          : document.querySelector('.lab-states')?.getBoundingClientRect();
      if (!stage || !controls) return;
      setCameraInset({ bottom: Math.max(0, stage.bottom - controls.top + LAB.insetGapPx) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    for (const sel of ['.lab', '.lab-stage', '.lab-states', '.lab-bottom']) {
      const el = document.querySelector(sel);
      if (el) ro.observe(el);
    }
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
      setCameraInset({ bottom: 0 });
    };
  }, [ready]);
}

/**
 * The timeline: ‹ ›, a dot per state, the scrubber (drag sets p; release settles to the nearest
 * step), play, speed and a readout written straight to the DOM as p moves.
 */
function MotionControls({ model }: { model: Model }) {
  const n = model.steps.length;
  const range = useRef<HTMLInputElement>(null);
  const readout = useRef<HTMLOutputElement>(null);
  const playing = usePlayer((s) => s.playing);
  const target = usePlayer((s) => s.target);
  const speed = usePlayer((s) => s.speed);
  useEffect(() => {
    const show = (p: number, scrubbing: boolean): void => {
      if (range.current && !scrubbing) range.current.value = String(p);
      if (readout.current) readout.current.textContent = `p ${p.toFixed(3)} / ${n}`;
    };
    const s0 = usePlayer.getState();
    show(s0.p, s0.scrubbing);
    return usePlayer.subscribe((s) => show(s.p, s.scrubbing));
  }, [n]);
  return (
    <>
      <button type="button" onClick={() => nudge(-1)} disabled={target === 0} aria-label="Back">
        ‹
      </button>
      <span className="lab-dots" role="group" aria-label="Steps">
        {Array.from({ length: n + 1 }, (_, k) => (
          <button
            key={k}
            type="button"
            className="lab-dot"
            aria-label={k === 0 ? 'The sheet' : `Step ${k}`}
            aria-current={k === target ? 'step' : undefined}
            onClick={() => goTo(k)}
          />
        ))}
      </span>
      <button type="button" onClick={() => nudge(1)} disabled={target === n} aria-label="Next">
        ›
      </button>
      <button type="button" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}>
        {playing ? '❚❚' : '▶'}
      </button>
      <input
        ref={range}
        className="lab-scrub"
        type="range"
        min={0}
        max={n}
        step={LAB.scrubStep}
        defaultValue={0}
        aria-label="Playhead"
        onInput={(e) => scrub(Number(e.currentTarget.value))}
        onPointerUp={endScrub}
        onPointerCancel={endScrub}
        onKeyUp={endScrub}
        onBlur={endScrub}
      />
      <select
        className="lab-speed"
        aria-label="Speed"
        value={speed}
        onChange={(e) => setSpeed(Number(e.currentTarget.value))}
      >
        {LAB.speeds.map((x) => (
          <option key={x} value={x}>
            {x}×
          </option>
        ))}
      </select>
      <output ref={readout} className="lab-readout" />
    </>
  );
}

/** The state view: jump between resting states (allowed only in the lab). */
function StateControls({ model }: { model: Model }) {
  const last = model.states.length - 1;
  const k = usePlayer((s) => Math.round(s.p));
  return (
    <>
      <button type="button" onClick={() => jump(Math.max(0, k - 1))} disabled={k === 0}>
        ‹
      </button>
      <span className="lab-state-label">
        state {k} / {last}
      </span>
      <button type="button" onClick={() => jump(Math.min(last, k + 1))} disabled={k === last}>
        ›
      </button>
    </>
  );
}

/**
 * Development lab: the cup on the stage, driven by the playhead (‹ ›, step dots, ←/→,
 * the scrubber, play and speed) or, in the state view, stepped between resting states.
 */
export function Lab() {
  const modelId = useLabView((v) => v.modelId);
  const view = useLabView((v) => v.view);
  const open = useLabView((v) => v.open);
  const { loaded, error } = useLabModel(modelId);
  const model = loaded?.model ?? null;
  const [mode, setMode] = useState<'motion' | 'states'>('motion');
  const { focus, atSheet } = useFocus(model ?? EMPTY);
  const step = model && focus ? model.steps[focus.step] : undefined;
  const lastId = useRef<string | null>(null);
  useEffect(() => {
    if (!model) return;
    // A new model starts at the sheet; a recompiled one keeps its step and t (hot reload).
    const p = lastId.current === model.id ? usePlayer.getState().p : 0;
    lastId.current = model.id;
    loadPlayer(model, p);
    if (!Number.isInteger(p)) scrub(p);
  }, [model]);
  useArrowKeys();
  useControlsInset(model !== null);
  useEffect(() => {
    // Development handle for scripts that drive the lab and read its timings.
    Object.assign(window, {
      __lab: {
        player: usePlayer,
        view: useLabView,
        playhead,
        goTo,
        nudge,
        jump,
        scrub,
        endScrub,
        stats: poseStats,
        resetPoseStats,
      },
    });
  }, []);
  return (
    <div className="lab" data-panel={open ? 'open' : 'closed'}>
      <h1 className="lab-title">Lab</h1>
      <div className="lab-bottom">
        <LabPanel model={model} error={error} compileMs={loaded?.compileMs ?? 0} />
        {model ? (
          <div className="lab-states" aria-label={mode === 'motion' ? 'Motion view' : 'State view'}>
            {mode === 'motion' ? <MotionControls model={model} /> : <StateControls model={model} />}
            <button
              type="button"
              className="lab-mode"
              onClick={() => {
                jump(Math.round(usePlayer.getState().p));
                setMode(mode === 'motion' ? 'states' : 'motion');
              }}
            >
              {mode === 'motion' ? 'State view' : 'Motion'}
            </button>
            <p className="lab-step-text">
              {model.title}:{' '}
              {step && !atSheet
                ? `${(focus?.step ?? 0) + 1}. ${step.text}`
                : 'the sheet, before the first step.'}
            </p>
          </div>
        ) : null}
      </div>
      {error ? <p className="lab-error">{error}</p> : null}
      <ResetViewPill />
      <div className="lab-stage">
        <Suspense fallback={null}>
          <Stage always>
            {model ? (
              <>
                <PlayerClock />
                <PaperMesh
                  model={model}
                  playhead={readP}
                  renderOverlay={(paper) => <PaperDebug {...paper} view={view} />}
                />
                {view.solver ? <SolverMesh model={model} playhead={readP} /> : null}
              </>
            ) : null}
            <StepCamera model={model} />
          </Stage>
        </Suspense>
      </div>
    </div>
  );
}
