import { useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { stepComplexity } from '../engine/complexity.ts';
import { movingFacets, maxVertexSpeed } from '../engine/motion/focus.ts';
import { levelsOf } from '../engine/motion/levels.ts';
import { poseAt } from '../engine/motion/pose.ts';
import { modelTiming, stepDurationMs } from '../engine/motion/timing.ts';
import { onSolvedMotion, solvedVersion } from '../engine/motion/prepared.ts';
import { phaseStrain, type PhaseStrain } from '../engine/motion/phaseStrain.ts';
import { strainOf, strainRig, type Strain } from '../engine/motion/strain.ts';
import { validateModel } from '../engine/validate.ts';
import type { Model, Step } from '../engine/types.ts';
import { LAB } from './numbers.ts';
import { buildPaperMesh } from '../engine/mesh/buildMesh.ts';
import { poseStats } from '../scene/paper/poseStats.ts';
import type { DebugView } from './debugView.ts';
import { goTo, jump, usePlayer } from '../state/player.ts';
import { CreasePattern } from './CreasePattern.tsx';
import {
  setLoop,
  setModelId,
  setOpen,
  setTab,
  toggleView,
  useLabView,
  type LabTab,
} from './labStore.ts';
import { currentCatalog } from './labModels.ts';
import { classOf } from './labFormat.ts';
import { useFocus } from './useFocus.ts';
import { solveSourceText, solvedAt } from './solvePreview.ts';

const TOGGLES: { key: keyof DebugView; label: string }[] = [
  { key: 'wireframe', label: 'Wireframe' },
  { key: 'ids', label: 'Facet ids' },
  { key: 'levels', label: 'Levels' },
  { key: 'angles', label: 'Angles' },
  { key: 'moving', label: 'Moving' },
  { key: 'hinge', label: 'Hinge axis' },
  { key: 'solver', label: 'Solver mesh' },
];

function StepList({ model }: { model: Model }) {
  const { focus, atSheet } = useFocus(model);
  return (
    <ol className="lab-steps">
      {model.steps.map((step: Step, j) => {
        const c = stepComplexity(model, j);
        return (
          <li key={step.id} aria-current={!atSheet && focus?.step === j ? 'step' : undefined}>
            <button type="button" onClick={() => goTo(j + 1)}>
              <span className="lab-step-n">{j + 1}</span>
              <span className="lab-step-body">
                <span>{step.text}</span>
                <span className="lab-step-meta">
                  {step.phases.map((ph) => classOf(ph.transition)).join(' · ')}
                  {` · score ${c.score} · ${c.band}`}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

const SLOT = '—';

/** The validation report as of `solvedVersion()` (passed so a new solve makes a new report). */
const validateAt = (model: Model, _solved: number) => validateModel(model);
const DEG = 180 / Math.PI;

/** The solver's numbers at playhead `p`: iterations, and the residual of the frame shown. */
function solverText(model: Model, p: number): { iterations: string; residual: string } {
  const at = solvedAt(model, p);
  if (!at) return { iterations: SLOT, residual: SLOT };
  const { run } = at;
  const k = Math.min(run.frameCount - 1, Math.round(at.frame));
  const o = run.options;
  let worstLen = 0;
  let worstCrease = 0;
  for (let i = 0; i < run.frameCount; i++) {
    worstLen = Math.max(worstLen, run.length[i]!);
    worstCrease = Math.max(worstCrease, run.crease[i]!);
  }
  return {
    iterations:
      `${o.substeps} × ${o.iterations} per frame · ${run.frameCount} frames · ${run.ms.toFixed(0)} ms · ` +
      `lift ${run.lift.toFixed(3)} · below its floor ${run.slab.toExponential(1)} · ${run.sound ? 'sound' : 'unsound: an error for this model'}`,
    residual:
      `frame ${k}: length ${run.length[k]!.toExponential(1)} · crease ${(run.crease[k]! * DEG).toFixed(1)}° · ` +
      `flat ${(run.flat[k]! * DEG).toFixed(1)}° (phase worst ${worstLen.toExponential(1)}, ${(worstCrease * DEG).toFixed(1)}°)`,
  };
}

/** A strain as a signed percentage: + stretched, − shortened. */
const strainPct = (s: Strain): string =>
  `${s.sign < 0 && s.value > 0 ? '−' : '+'}${(s.value * 100).toFixed(3)}%`;

function Metrics({ model }: { model: Model }) {
  const { focus, atSheet } = useFocus(model);
  const strain = useRef<HTMLOutputElement>(null);
  // The render mesh at paper scale, posed here (not the scene's), for the strain row.
  const strainMesh = useMemo(() => {
    const mesh = buildPaperMesh(model, 1);
    return { mesh, rig: strainRig(mesh) };
  }, [model]);
  const speed = useRef<HTMLOutputElement>(null);
  const update = useRef<HTMLOutputElement>(null);
  const iterations = useRef<HTMLOutputElement>(null);
  const residual = useRef<HTMLOutputElement>(null);
  const source = useRef<HTMLOutputElement>(null);
  useEffect(() => {
    const tick = (): void => {
      const p = usePlayer.getState().p;
      if (speed.current) speed.current.textContent = `${maxVertexSpeed(model, p).toFixed(3)} /s`;
      if (update.current) {
        const s = poseStats;
        update.current.textContent = s.frames
          ? `${(s.updateMs / s.frames).toFixed(2)} ms (worst ${s.updateMaxMs.toFixed(2)})`
          : SLOT;
      }
      const solver = solverText(model, p);
      if (iterations.current) iterations.current.textContent = solver.iterations;
      if (residual.current) residual.current.textContent = solver.residual;
      if (source.current) source.current.textContent = solveSourceText(model, p);
      if (strain.current) strain.current.textContent = strainText(p);
    };
    // The phase's worst strain is swept once per phase (and again when a solve arrives).
    let worstKey = '';
    let worst: PhaseStrain | null = null;
    const strainText = (p: number): string => {
      const { mesh, rig } = strainMesh;
      const n = model.steps.length;
      if (n === 0) return SLOT;
      const q = Math.min(n, Math.max(0, p));
      const j = Math.min(n - 1, Math.floor(q));
      const timing = modelTiming(model)[j]!;
      const tau = (q - j) * timing.total;
      let i = 0;
      while (i + 1 < timing.start.length && tau >= timing.start[i + 1]!) i++;
      const key = `${j}.${i}.${solvedVersion()}`;
      if (key !== worstKey) {
        worstKey = key;
        worst = phaseStrain(model, j, i, mesh, rig);
      }
      poseAt(model, q, mesh, mesh.positions);
      const now = strainOf(rig, mesh);
      return (
        `this frame ${strainPct(now)} · phase ${j + 1}.${i + 1} worst ${strainPct(worst!)} ` +
        `at ${worst!.at.toFixed(3)}`
      );
    };
    tick();
    const id = setInterval(tick, 1000 / LAB.metricsHz);
    return () => clearInterval(id);
  }, [model, strainMesh]);
  if (!focus) return <p>This model has no steps.</p>;
  const phases = model.steps[focus.step]!.phases;
  const levels = [...levelsOf(model, focus.nearest).values()];
  const rows: [string, ReactNode][] = [
    ['Step', `${focus.step + 1} of ${model.steps.length} · ${model.steps[focus.step]!.id}`],
    ['Phase', `${focus.phase + 1} of ${phases.length} · ${focus.phaseRef.op.kind}`],
    ['Class', classOf(focus.phaseRef.transition)],
    ['Facets', String(model.finalLeaves.length)],
    ['Moving facets', String(movingFacets(focus.phaseRef).size)],
    ['Levels', levels.length ? `${Math.min(...levels)} to ${Math.max(...levels)}` : SLOT],
    ['Step duration', `${(stepDurationMs(model, focus.step) / 1000).toFixed(2)} s`],
    ['Max vertex speed', <output key="v" ref={speed} />],
    ['Paper update', <output key="u" ref={update} />],
    ['Complexity score', SLOT],
    ['Band', SLOT],
    ['Solver iterations', <output key="i" ref={iterations} />],
    ['Solver residual', <output key="r" ref={residual} />],
    ['Solved motion', <output key="s" ref={source} />],
    ['Strain', <output key="t" ref={strain} />],
  ];
  return (
    <dl className="lab-metrics" data-sheet={atSheet ? '' : undefined}>
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Check({ model, error }: { model: Model; error: string | null }) {
  const solved = useSyncExternalStore(onSolvedMotion, solvedVersion);
  const report = useMemo(() => validateAt(model, solved), [model, solved]);
  return (
    <div className="lab-check">
      {error ? <p className="lab-error-inline">Compile error: {error}</p> : null}
      <p>
        {report.errors.length} errors, {report.warnings.length} warnings
      </p>
      <ul>
        {report.errors.map((i, k) => (
          <li key={`e${k}`} className="lab-issue-error">
            <b>{i.kind}</b> {i.where}: {i.message}
          </li>
        ))}
        {report.warnings.map((i, k) => (
          <li key={`w${k}`} className="lab-issue-warning">
            <b>{i.kind}</b> {i.where}: {i.message}
          </li>
        ))}
      </ul>
    </div>
  );
}

const TABS: { id: LabTab; label: string }[] = [
  { id: 'steps', label: 'Steps' },
  { id: 'metrics', label: 'Metrics' },
  { id: 'pattern', label: 'Pattern' },
  { id: 'check', label: 'Check' },
];

/**
 * The lab's tool panel: a side panel on wide screens, a bottom drawer on narrow
 * ones. The model picker and the overlay toggles stay in view; the tabs hold the step list, the
 * metrics, the crease pattern and the validation report.
 */
export function LabPanel({
  model,
  error,
  compileMs,
}: {
  model: Model | null;
  error: string | null;
  compileMs: number;
}) {
  const open = useLabView((s) => s.open);
  const tab = useLabView((s) => s.tab);
  const view = useLabView((s) => s.view);
  const loop = useLabView((s) => s.loop);
  const modelId = useLabView((s) => s.modelId);
  // Re-checked as solved motions arrive: their motion warnings need the solve.
  const solved = useSyncExternalStore(onSolvedMotion, solvedVersion);
  const issues = useMemo(() => (model ? validateAt(model, solved) : null), [model, solved]);
  return (
    <aside className="lab-panel" data-open={open ? '' : undefined} aria-label="Lab tools">
      <button
        type="button"
        className="lab-panel-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? 'Hide tools' : 'Tools'}
      </button>
      {open ? (
        <div className="lab-panel-body">
          <label className="lab-picker">
            Model
            <select value={modelId} onChange={(e) => setModelId(e.currentTarget.value)}>
              {currentCatalog().map((e) => (
                <option key={e.id} value={e.id}>
                  {e.id}
                </option>
              ))}
            </select>
            <span className="lab-compile">
              {model ? `${compileMs.toFixed(0)} ms to compile` : 'loading'}
            </span>
          </label>
          <div className="lab-chips" role="group" aria-label="Overlays">
            {TOGGLES.map((t) => (
              <button
                key={t.key}
                type="button"
                aria-pressed={view[t.key]}
                onClick={() => toggleView(t.key)}
              >
                {t.label}
              </button>
            ))}
            <button type="button" aria-pressed={loop} onClick={() => setLoop(!loop)}>
              Loop step
            </button>
          </div>
          <div className="lab-tabs" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
              >
                {t.label}
                {t.id === 'check' && issues
                  ? ` ${issues.errors.length}/${issues.warnings.length}`
                  : ''}
              </button>
            ))}
          </div>
          <div className="lab-tab-body" role="tabpanel">
            {model ? (
              tab === 'steps' ? (
                <StepList model={model} />
              ) : tab === 'metrics' ? (
                <Metrics model={model} />
              ) : tab === 'pattern' ? (
                <CreasePattern model={model} />
              ) : (
                <Check model={model} error={error} />
              )
            ) : null}
          </div>
          {model && tab === 'steps' ? (
            <button type="button" className="lab-sheet-btn" onClick={() => jump(0)}>
              Back to the sheet
            </button>
          ) : null}
        </div>
      ) : null}
    </aside>
  );
}
