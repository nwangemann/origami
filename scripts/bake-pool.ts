// The bake's pool of worker processes (`bake-worker.ts`). The parent hands out tasks from one
// list per model: a worker keeps to the model it has loaded while that list has tasks, then takes
// the first list no worker has opened, so the lists are given costliest first and each model is
// loaded once while there are models left; after that it joins the list with the most tasks. A
// worker that fails a task, ends early or takes longer than the limit ends the whole run with an
// error; nothing is returned then.
import { fork, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { METRIC_PENETRATION_SAMPLES } from '../src/engine/metricConstants.ts';

/** The longest one task may take at the usual sample count, in ms, before the run is failed. */
const TASK_LIMIT_MS = 240_000;
/** Characters of a pose fingerprint. */
const FINGERPRINT_LENGTH = 16;

/**
 * What a worker does: `solve` workers solve, `verdict` workers measure, compute the openness of
 * resting states, the framing sets, the finished paper and the bloom, and never solve a phase.
 */
export type Role = 'solve' | 'verdict';

export interface Task {
  kind: 'solve' | 'verdict' | 'control' | 'fixture' | 'open' | 'hold' | 'frame' | 'end' | 'bloom';
  /** The model's id. */
  id: string;
  /**
   * "step.phase", 1-based ('' for the control, the fixture, `frame`, `end` and `bloom`; the state's number for `open`, the
   * 0-based step for `hold`). */
  phase: string;
  /** For a verdict: moments `thru` is taken between, when not the usual count. */
  samples?: number | undefined;
  /** For a verdict: also return a fingerprint of every pose measured. */
  poses?: boolean;
}

export interface Pooled {
  /** Each task's result, as its worker returned it. */
  results: Map<Task, unknown>;
  /** Processor time the workers used, start to end, in ms. */
  cpuMs: number;
  /** Times a worker loaded a model. */
  loads: number;
  /** Per measure, results the store answered and results made (`bake-store.ts`). */
  store: Record<string, [number, number]>;
  /** The tasks in which a measure the store keeps was run. */
  made: Set<Task>;
}

/**
 * A running fingerprint of poses: `add` takes the first `floats` numbers of `positions` as they
 * are, `done` returns the digest. Equal fingerprints mean the same poses, bit for bit, in order.
 */
export function poseFingerprint(positions: Float32Array, floats: number) {
  const hash = createHash('sha1');
  const bytes = new Uint8Array(positions.buffer, positions.byteOffset, floats * 4);
  return {
    add: (): void => void hash.update(bytes),
    done: (): string => hash.digest('hex').slice(0, FINGERPRINT_LENGTH),
  };
}

type Reply =
  | { ready: true; cpu: number }
  | { n: number; ok: true; result: unknown; cpu: number; store: Record<string, [number, number]> }
  | { n: number; ok: false; error: string; cpu: number };

/** Runs every task of `lists` (one list per model) on `jobs` fresh workers of one role. */
export function runTasks(role: Role, lists: Task[][], jobs: number): Promise<Pooled> {
  const queues = lists.map((l) => [...l]);
  const total = queues.reduce((n, q) => n + q.length, 0);
  const results = new Map<Task, unknown>();
  const store: Pooled['store'] = {};
  const made = new Set<Task>();
  const opened = new Set<Task[]>();
  if (total === 0) return Promise.resolve({ results, cpuMs: 0, loads: 0, store, made });
  const entry = fileURLToPath(new URL('./bake-worker.ts', import.meta.url));
  return new Promise((done, fail) => {
    const children: ChildProcess[] = [];
    const cpu: number[] = [];
    let live = 0;
    let loads = 0;
    let over = false;
    const stop = (error: Error): void => {
      if (over) return;
      over = true;
      for (const c of children) c.kill('SIGKILL');
      fail(error);
    };
    for (let w = 0; w < Math.min(jobs, total); w++) {
      const child = fork(entry, [role], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
      children.push(child);
      cpu.push(0);
      live++;
      let model = '';
      let task: Task | undefined;
      let timer: NodeJS.Timeout | undefined;
      const name = (): string => (task ? `${task.kind} ${task.id} ${task.phase}`.trim() : 'start');
      const next = (): void => {
        const waiting = queues.filter((q) => q.length > 0);
        const queue =
          waiting.find((q) => q[0]!.id === model) ??
          waiting.find((q) => !opened.has(q)) ??
          waiting.reduce<Task[] | undefined>(
            (a, b) => (a && a.length >= b.length ? a : b),
            undefined,
          );
        if (queue) opened.add(queue);
        task = queue?.shift();
        if (!task) {
          child.disconnect();
          return;
        }
        if (task.id !== model) loads++;
        model = task.id;
        const limit = TASK_LIMIT_MS * Math.max(1, (task.samples ?? 0) / METRIC_PENETRATION_SAMPLES);
        timer = setTimeout(
          () => stop(new Error(`bake: ${name()} took over ${limit / 1000} s; worker killed`)),
          limit,
        );
        child.send(task);
      };
      child.on('message', (m: Reply) => {
        clearTimeout(timer);
        cpu[w] = m.cpu;
        if ('n' in m) {
          if (!m.ok) return stop(new Error(`bake: ${name()} failed: ${m.error}`));
          results.set(task!, m.result);
          for (const [measure, [kept, run]] of Object.entries(m.store)) {
            const count = (store[measure] ??= [0, 0]);
            count[0] += kept;
            count[1] += run;
            if (run) made.add(task!);
          }
        }
        task = undefined;
        if (!over) next();
      });
      child.on('error', (e) => stop(new Error(`bake: a worker failed at ${name()}: ${e.message}`)));
      child.on('exit', (code, signal) => {
        clearTimeout(timer);
        if (over) return;
        if (task || code !== 0) {
          return stop(new Error(`bake: a worker ended (${signal ?? `code ${code}`}) at ${name()}`));
        }
        if (--live > 0) return;
        if (results.size !== total) {
          return stop(new Error(`bake: ${total - results.size} tasks were left without a worker`));
        }
        over = true;
        done({ results, cpuMs: cpu.reduce((a, b) => a + b, 0), loads, store, made });
      });
    }
  });
}
