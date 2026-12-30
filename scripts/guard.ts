// The regression guard, run by `npm run check`. Six things, held to
// `guard.golden.json` beside this script and to the baked files:
//   1. a digest of every catalog model's states (the flat sheet and the state after each step):
//      each leaf facet's polygon in plane space, its stacking rank, every crease angle and bend, rounded
//      so floating-point noise cannot change it. Any change fails.
//   2. the drawn verdict (`scripts/verdict.json`, measured by `npm run bake` on the paper as it
//      is drawn): it must come from this source and these baked files (its digest is recomputed
//      here, and so is each model's own digest, which is what lets a bake carry a model's
//      readings over), and every phase with motion must read no paper passing through paper, no
//      layer on the wrong side of one it lies on at both ends by more than METRIC_LAYER_MAX, and
//      a strain of at most METRIC_STRAIN_MAX. The phases listed under `over` in the golden data
//      are over the strain limit today; each is held to the reading written there, which may not
//      rise.
//   3. the drawn mesh's size: the triangles the page draws for a model (its facets' grids and the
//      seam strips) may not pass the ceiling under `triangles` in the golden data, and every model
//      has one. Posing, the motion measures and the page's load all grow with it.
//   4. the finished paper of every whole model (`<id>.end.baked.json`): the page's mesh is
//      posed at rest on the last step again and must give the file's paper to 1e-7 m,
//      and the file's openness and view must be the last ones of the openness and framing files.
//      The rest tables of the openness file (`open` phases) must be, to 1e-7 m, those the
//      page's mesh gives when it works them out itself.
//   5. the sun's shadow map holds the paper of every model through every fold (`sun-reach.ts`).
//   6. how every phase is played: its track, the guide's name where a guide plays it, and how long
//      it takes. So a new guide that takes over a phase of another model, or a changed duration,
//      fails here until it is recorded.
// Every phase with motion plays a real motion: one whose guide or solve is not sound is an error
// of the model (`npm run validate:models`) and fails the bake, so no verdict covers it.
// It reads the verdict and never solves; playing each published model's baked bloom on the drawn
// mesh (`bloomFaults`) is most of its time. The verdict's digest covers the baked files, so a file
// that no longer fits its model fails here as a stale verdict until `npm run bake`.
//
//   node scripts/guard.ts            compare
//   node scripts/guard.ts --update   rewrite guard.golden.json from the current models and bakes
// `--update` never adds a phase to `over` and never raises a reading there: it lowers a reading
// that fell and drops a phase that is back within the limit. A new exception is written by hand.
// It never changes a `triangles` ceiling either: that number is a budget, set by hand. For a model
// that has none it proposes one, a little above what the model draws and at most `CEILING_MOST`.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '../src/engine/compile.ts';
import { METRIC_LAYER_MAX, METRIC_STRAIN_MAX } from '../src/engine/metricConstants.ts';
import { apply } from '../src/engine/geom/iso.ts';
import { hashString, modelHash } from '../src/engine/motion/hash.ts';
import { modelTiming } from '../src/engine/motion/timing.ts';
import type { FlatState, Model } from '../src/engine/types.ts';
import { catalog, published, wholeModels } from '../src/models/index.ts';
import { buildPaperMesh } from '../src/engine/mesh/buildMesh.ts';
import { bloomFaults } from './bloom.ts';
import { finishedFaults } from './finished.ts';
import { openRestFaults } from './openness.ts';
import { readFraming } from './framing.ts';
import { sunFault } from './sun-reach.ts';
import { modelDigests, sourceDigest } from './bake-inputs.ts';
import { movingPhases, playBaked, readVerdicts } from './verdict.ts';

const here = dirname(fileURLToPath(import.meta.url));
const goldenPath = join(here, 'guard.golden.json');

/** Places kept for plane coordinates (paper units) and crease angles (degrees). */
const COORD_PLACES = 5;
const ANGLE_PLACES = 2;
/** A proposed ceiling: this much above what a model draws, rounded up, and never over the most. */
const CEILING_ROOM = 1.05;
const CEILING_STEP = 500;
const CEILING_MOST = 48_000;
/** Two strain readings closer than this are the same reading. */
const STRAIN_EPS = 1e-9;

interface GoldenModel {
  /** One digest per state: states[0] is the flat sheet, states[k] the state after step k. */
  states: string[];
  /** How each phase is played, by "step.phase" (`playOf`). */
  phases?: Record<string, string>;
  /** Phases over the strain limit today, with the strain each is held to (a fraction). */
  over?: Record<string, number>;
  /** The most triangles the drawn mesh may have, seam strips included. */
  triangles?: number;
}
type Golden = Record<string, GoldenModel>;

/** Rounds to `places` decimals as text, with −0 written as 0. */
const fix = (x: number, places: number): string => {
  const s = x.toFixed(places);
  return Number(s) === 0 ? (0).toFixed(places) : s;
};

function stateDigest(model: Model, s: FlatState): string {
  const out: string[] = [];
  for (const id of s.leaves.toSorted((a, b) => a - b)) {
    const xf = s.xf.get(id)!;
    const poly = model.facets[id]!.poly.map((p) => apply(xf, p));
    out.push(
      `f${id} r${s.rank.get(id)} ` +
        poly.map(([x, y]) => `${fix(x, COORD_PLACES)},${fix(y, COORD_PLACES)}`).join(' '),
    );
  }
  for (const [label, m] of [
    ['a', s.angle],
    ['s', s.shape],
  ] as const) {
    if (!m) continue;
    for (const [c, deg] of [...m.entries()].toSorted((a, b) => a[0] - b[0])) {
      out.push(`${label}${c} ${fix(deg, ANGLE_PLACES)}`);
    }
  }
  for (const b of s.bends ?? []) {
    const ends = [b.a, b.b].flat().map((x) => fix(x, COORD_PLACES));
    out.push(`b${b.facet} ${ends.join(',')} ${fix(b.angle, ANGLE_PLACES)}`);
  }
  return hashString(out.join('\n'));
}

/** How each phase is played, by "step.phase": its track, its guide if it has one, and its time. */
const playOf = (model: Model): Record<string, string> =>
  Object.fromEntries(
    model.steps.flatMap((s, j) =>
      s.phases.map(({ transition }, i) => {
        const track = transition.kind === 'guided' ? `guided ${transition.guide}` : transition.kind;
        return [`${j + 1}.${i + 1}`, `${track}, ${Math.round(modelTiming(model)[j]!.dur[i]!)} ms`];
      }),
    ),
  );

const update = process.argv.includes('--update');
const golden: Golden = existsSync(goldenPath)
  ? (JSON.parse(readFileSync(goldenPath, 'utf8')) as Golden)
  : {};
const current: Golden = {};
const failures: string[] = [];
let judged = 0;
const notes: string[] = [];
const verdicts = readVerdicts();
const verdictFresh = verdicts !== null && verdicts.digest === sourceDigest();
if (!verdictFresh) {
  failures.push(
    verdicts
      ? 'the drawn verdict is stale: the engine, a model, the mesh builder or a baked file changed since it was measured (run npm run bake)'
      : 'there is no drawn verdict (run npm run bake)',
  );
}
const inputs = modelDigests();
/** A strain as the tables print it. */
const percent = (x: number): string => `${(x * 100).toFixed(2)}%`;

for (const entry of catalog) {
  const { definition, meta } = await entry.load();
  const model = compile(definition, meta);
  const states = model.states.map((s) => stateDigest(model, s));
  const phases = playOf(model);
  const g = golden[entry.id];
  // The drawn verdict, phase by phase; what is over the limit and listed is carried forward.
  const over: Record<string, number> = {};
  if (verdictFresh) {
    if (verdicts.inputs?.[entry.id] !== inputs[entry.id]) {
      failures.push(
        `${entry.id}: its drawn verdict was not measured from this model's inputs (run npm run bake -- --all)`,
      );
    }
    for (const key of movingPhases(model)) {
      const v = verdicts.models[entry.id]?.[key];
      if (!v) {
        failures.push(`${entry.id} ${key}: no drawn verdict (run npm run bake)`);
        continue;
      }
      // A reading that is missing, null or not a number fails: a comparison with such a value is
      // false (or, for null, true), so each test is written to pass only on a finite number.
      const unread = (['thru', 'pen', 'strain'] as const).filter(
        (name) => typeof v[name] !== 'number' || !Number.isFinite(v[name]),
      );
      if (unread.length > 0) {
        failures.push(
          `${entry.id} ${key}: its drawn verdict has no number for ${unread.join(', ')} (run npm run bake -- --all)`,
        );
        continue;
      }
      if (!(v.thru === 0)) {
        failures.push(`${entry.id} ${key}: ${v.thru} facet pairs pass through each other as drawn`);
      }
      if (!(v.pen <= METRIC_LAYER_MAX)) {
        failures.push(
          `${entry.id} ${key}: a layer lies ${v.pen} layers deep on the wrong side of one it rests on, as drawn (at most ${METRIC_LAYER_MAX})`,
        );
      }
      judged++;
      if (v.strain <= METRIC_STRAIN_MAX) continue;
      const held = g?.over?.[key];
      if (held === undefined) {
        failures.push(
          `${entry.id} ${key}: strain ${percent(v.strain)} as drawn, over ${percent(METRIC_STRAIN_MAX)}`,
        );
      } else {
        over[key] = Math.min(held, v.strain);
        if (v.strain > held + STRAIN_EPS) {
          failures.push(
            `${entry.id} ${key}: strain ${percent(v.strain)} as drawn, up from the ${percent(held)} it is held to`,
          );
        } else if (v.strain < held - STRAIN_EPS) {
          notes.push(
            `${entry.id} ${key}: strain down from ${percent(held)} to ${percent(v.strain)}`,
          );
        }
      }
    }
    for (const key of Object.keys(g?.over ?? {})) {
      if (!(key in over)) notes.push(`${entry.id} ${key}: no longer over the strain limit`);
    }
  } else if (g?.over) {
    Object.assign(over, g.over);
  }
  current[entry.id] = {
    states,
    phases,
    ...(Object.keys(over).length ? { over } : {}),
    ...(g?.triangles === undefined ? {} : { triangles: g.triangles }),
  };
  const mesh = buildPaperMesh(model, 1);
  const triangles = (mesh.index.length + mesh.seamIndex.length) / 3;
  if (g?.triangles === undefined) {
    const ceiling = Math.ceil((triangles * CEILING_ROOM) / CEILING_STEP) * CEILING_STEP;
    const none = `${entry.id}: no ceiling for its drawn mesh, which has ${triangles} triangles`;
    if (ceiling > CEILING_MOST) {
      failures.push(`${none}: more than any is proposed for (draw fewer, or write one by hand)`);
    } else if (update) {
      current[entry.id]!.triangles = ceiling;
      notes.push(`${none}: ${ceiling} proposed and written`);
    } else {
      failures.push(`${none} (npm run guard -- --update proposes ${ceiling})`);
    }
  } else if (triangles > g.triangles) {
    failures.push(
      `${entry.id}: its drawn mesh has ${triangles} triangles, over its ceiling of ${g.triangles}`,
    );
  }

  // Read whatever the bake's state: the light's numbers are not among its inputs.
  const framing = readFraming(entry.id);
  const cut = framing && framing.hash === modelHash(model) ? sunFault(model, framing) : null;
  if (cut) failures.push(`${entry.id}: ${cut}`);

  // With a stale bake there is nothing to compare: that has failed already.
  if (
    verdictFresh &&
    model.steps.some((s) => s.phases.some((ph) => ph.transition.kind === 'open'))
  ) {
    const faults = playBaked(model)
      ? openRestFaults({ model, mesh: buildPaperMesh(model), facing: new Int8Array(0) })
      : ['its motions are not from this model'];
    for (const fault of faults) {
      failures.push(
        `${entry.id}: its baked rest tables are not those of the paper as posed (${fault})`,
      );
    }
  }
  if (verdictFresh && wholeModels.includes(entry)) {
    const faults = playBaked(model)
      ? finishedFaults(model, buildPaperMesh(model))
      : ['its motions are not from this model'];
    for (const fault of faults) {
      failures.push(`${entry.id}: its baked finished paper is not the paper as posed (${fault})`);
    }
    if (published.includes(entry) && faults.length === 0) {
      for (const fault of bloomFaults(model))
        failures.push(`${entry.id}: its baked bloom (${fault})`);
    }
  }

  if (!g) {
    notes.push(`${entry.id}: not in the golden data yet`);
    continue;
  }
  if (g.states.length !== states.length) {
    failures.push(
      `${entry.id}: ${states.length - 1} steps, the golden data has ${g.states.length - 1}`,
    );
  }
  for (let k = 0; k < Math.min(g.states.length, states.length); k++) {
    if (g.states[k] !== states[k]) {
      const where =
        k === 0 ? 'the flat sheet' : `the state after step ${k} (${model.steps[k - 1]!.id})`;
      failures.push(`${entry.id}: ${where} changed (geometry, layer order or crease angles)`);
    }
  }
  const held = g.phases ?? {};
  for (const key of new Set([...Object.keys(held), ...Object.keys(phases)])) {
    if (held[key] !== phases[key]) {
      failures.push(
        `${entry.id} ${key}: played as "${phases[key] ?? 'no phase'}", ` +
          `the golden data has "${held[key] ?? 'no phase'}"`,
      );
    }
  }
}
for (const id of Object.keys(golden)) {
  if (!current[id]) notes.push(`${id}: in the golden data but no longer in the catalog`);
}

if (update) {
  writeFileSync(goldenPath, `${JSON.stringify(current, null, 2)}\n`);
  for (const n of notes) console.log(`  ${n}`);
  for (const f of failures) console.log(`  accepted: ${f}`);
  console.log(`guard: golden data rewritten for ${catalog.length} models`);
} else {
  for (const n of notes) console.log(`  ${n}`);
  for (const f of failures) console.error(`  ${f}`);
  console.log(
    `guard: ${catalog.length} models, ${judged} phases with motion judged as drawn, ` +
      `${failures.length} failing${notes.length ? ' (run npm run guard -- --update to record the notes)' : ''}`,
  );
  if (failures.length) {
    console.error(
      'guard: a stale bake or verdict needs npm run bake; an intended change to a model or to how a phase is played needs npm run guard -- --update',
    );
    process.exit(1);
  }
}
