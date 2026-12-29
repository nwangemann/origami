// The bake's store of measures: what makes a stale bake cheap (ADR 24).
//
// A stale model is compiled, solved and posed again in full, so whatever the engine does to the
// paper is seen. What the store spares is the measuring of poses that came out the same. Each
// costly measure is a module of its own under `scripts/measures/`, a function of its arguments
// alone. Its key is a digest of
//   - every argument, typed arrays bit for bit (the poses among them),
//   - the text of every file the measure's module imports, found by following its imports,
//   - this file, Node's version and the machine's kind.
// A result kept under that key is used; otherwise the measure runs and its result is kept.
//
// What keeps a key from leaving an input out:
//   - a measure is handed nothing but its arguments, and all of them are in the key;
//   - a value the key cannot take whole (a function, a Map, a class instance, a number that is not
//     finite) is an error, not skipped;
//   - a measure's imports may not reach the code that reads a model or poses paper, and its files
//     may not name the clock, the environment or chance: such a measure is refused;
//   - `npm run bake -- --all` measures everything and compares each result with the one kept
//     under the same key: one that differs fails the bake.
//
// The store never makes a model fresh. Which models are stale is decided as before
// (`bake-inputs.ts`), and `bake:check` and `npm run guard` know nothing of it.
//
// It is a folder outside the work tree, never committed: `bake-store` in the repository's git
// folder, which every worktree shares, or the folder `BAKE_STORE` names. A file is named by its
// key and holds its own digest, so one that was cut short or changed counts as absent. The bake
// removes the files used longest ago once the folder is over `STORE_LIMIT_MB`.
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reach, read } from './import-graph.ts';

/** Changed when the keys or the files are made another way: every kept result is then unused. */
const STORE_FORMAT = 1;
/** The folder's size at which the bake removes the files used longest ago, and what it leaves. */
const STORE_LIMIT_MB = 600;
const STORE_KEEP_MB = 400;
const DIGEST_LENGTH = 64;
/** Characters of a key that name its subfolder. */
const FAN = 2;

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** A measure the store can keep: `run` reads its arguments and nothing else. */
export interface Measure<A, R> {
  name: string;
  /** The module's own `import.meta.url`: its imports are in every key. */
  url: string;
  run: (args: A) => R;
}

/**
 * `off`: every measure runs and the store is not touched. `use`: a kept result is used. `check`:
 * every measure runs, and a kept result that differs is an error.
 */
export type StoreMode = 'off' | 'use' | 'check';

const MODES: readonly string[] = ['off', 'use', 'check'];
/** Set by the bake for its workers; any other process measures without the store. */
const mode = (process.env.BAKE_STORE_MODE ?? 'off') as StoreMode;
if (!MODES.includes(mode)) throw new Error(`bake: BAKE_STORE_MODE is '${mode}'`);

/** Where the store is: the folder `BAKE_STORE` names, or `bake-store` in the git folder. */
export function storeFolder(): string {
  const named = process.env.BAKE_STORE;
  if (named) return isAbsolute(named) ? named : resolve(root, named);
  const git = join(root, '.git');
  if (existsSync(git) && statSync(git).isDirectory()) return join(git, 'bake-store');
  if (existsSync(git)) {
    // A worktree: `.git` is a file that names its own folder, which names the shared one.
    const own = resolve(
      root,
      readFileSync(git, 'utf8')
        .replace(/^gitdir:\s*/, '')
        .trim(),
    );
    const common = join(own, 'commondir');
    if (existsSync(common)) {
      return join(resolve(own, readFileSync(common, 'utf8').trim()), 'bake-store');
    }
  }
  return join(root, 'node_modules/.cache/bake-store');
}

const sha = (text: string | Uint8Array): string => createHash('sha256').update(text).digest('hex');

/** Code a measure may not reach: it reads a model or poses paper, which only arguments may carry. */
const NOT_A_MEASURE =
  /^src\/models\/|^src\/engine\/(compile|motion\/pose)\.ts$|^scripts\/(?!measures\/)/;
/** What a measure's files may not name: a result must follow from the arguments alone. */
const NOT_ARGUMENTS =
  /\bprocess\.|\bglobalThis\b|Math\.random|\bDate\.|\bnew Date\b|\bperformance\.|['"]node:/;

const codes = new Map<string, string>();

/** A digest of every file a measure's module runs. Throws for a module that is no measure. */
function codeOf(measure: Measure<never, unknown>): string {
  const file = relative(root, fileURLToPath(measure.url));
  const known = codes.get(file);
  if (known !== undefined) return known;
  const lines = [...reach([file])].toSorted().map((f) => {
    const text = read(f);
    const named = NOT_ARGUMENTS.exec(text);
    if (f !== file && NOT_A_MEASURE.test(f)) {
      throw new Error(`bake: the measure ${file} reaches ${f}, which reads a model or poses paper`);
    }
    if (named) throw new Error(`bake: ${f}, run by the measure ${file}, names ${named[0]}`);
    return `${f}\n${sha(text)}`;
  });
  const code = sha(lines.join('\n'));
  codes.set(file, code);
  return code;
}

const isPlain = (v: object): boolean => {
  const proto = Object.getPrototypeOf(v) as unknown;
  return proto === Object.prototype || proto === Array.prototype || proto === null;
};

/**
 * A value as text, its typed arrays set aside in order: all of it, or an error. `-0` and a
 * number that is not finite have no JSON of their own, so they are errors too.
 */
function textOf(value: unknown, what: string): { text: string; views: ArrayBufferView[] } {
  const views: ArrayBufferView[] = [];
  const text = JSON.stringify(value, function (this: unknown, name: string, v: unknown): unknown {
    const refuse = (why: string): never => {
      throw new Error(`bake: ${what} holds ${why} at '${name}', which the store cannot take`);
    };
    if (ArrayBuffer.isView(v)) {
      views.push(v);
      return { $view: v.constructor.name, bytes: v.byteLength };
    }
    if (typeof v === 'number') {
      return Number.isFinite(v) && !Object.is(v, -0) ? v : refuse(`the number ${v}`);
    }
    if (typeof v === 'string' || typeof v === 'boolean' || v === null) return v;
    if (typeof v !== 'object') return refuse(`a ${typeof v}`);
    if (!isPlain(v)) return refuse(`a ${v.constructor.name}`);
    if ('$view' in v) return refuse('a field named $view');
    return v;
  });
  return { text, views };
}

const bytesOf = (v: ArrayBufferView): Uint8Array =>
  new Uint8Array(v.buffer, v.byteOffset, v.byteLength);

const own = sha(read('scripts/bake-store.ts'));

function keyOf<A>(measure: Measure<A, unknown>, args: A): string {
  const hash = createHash('sha256');
  const { text, views } = textOf(args, `an argument of ${measure.name}`);
  const head = [STORE_FORMAT, own, process.version, process.platform, process.arch];
  hash.update(`${head.join(' ')}\n${measure.name}\n${codeOf(measure as never)}\n`);
  hash.update(`${text.length}\n${text}`);
  for (const view of views) hash.update(bytesOf(view));
  return hash.digest('hex');
}

const VIEWS = {
  Uint8Array,
  Int8Array,
  Uint16Array,
  Int16Array,
  Uint32Array,
  Int32Array,
  Float32Array,
  Float64Array,
} as const;

/** A result as the text a file holds: its typed arrays as base64 in place. */
function bodyOf(result: unknown, what: string): string {
  const { text, views } = textOf(result, what);
  let k = 0;
  // Each placeholder is replaced in the order it was written, which is the order of `views`.
  return text.replace(/\{"\$view":"(\w+)","bytes":\d+\}/g, (_, type: string) => {
    if (!(type in VIEWS)) throw new Error(`bake: ${what} holds a ${type}`);
    return `{"$view":"${type}","data":"${Buffer.from(bytesOf(views[k++]!)).toString('base64')}"}`;
  });
}

const resultOf = (body: string): unknown =>
  JSON.parse(body, (_, v: unknown) => {
    if (v === null || typeof v !== 'object' || !('$view' in v)) return v;
    const { $view, data } = v as { $view: keyof typeof VIEWS; data: string };
    const bytes = Buffer.from(data, 'base64');
    const View = VIEWS[$view];
    // A copy: the bytes of a Buffer may lie anywhere in a shared pool.
    return new View(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  });

const pathOf = (key: string): string => join(storeFolder(), key.slice(0, FAN), `${key}.json`);

/** What `act` gives for a file of the store, or null when another bake removed the file first. */
function ifThere<T>(act: () => T): T | null {
  try {
    return act();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** The body kept under a key, or null when there is none that holds its own digest. */
function kept(key: string): string | null {
  const text = ifThere(() => readFileSync(pathOf(key), 'utf8'));
  if (text === null) return null;
  const body = text.slice(DIGEST_LENGTH);
  return sha(body) === text.slice(0, DIGEST_LENGTH) ? body : null;
}

function keep(key: string, body: string): void {
  const path = pathOf(key);
  mkdirSync(dirname(path), { recursive: true });
  // Written beside and renamed: another bake never reads half a file.
  const part = `${path}.${process.pid}`;
  writeFileSync(part, sha(body) + body);
  renameSync(part, path);
}

/** Per measure, results taken from the store and results made, since `takeTally` last ran. */
let tally: Record<string, [number, number]> = {};

export function takeTally(): Record<string, [number, number]> {
  const out = tally;
  tally = {};
  return out;
}

/**
 * A measure's result for these arguments: kept or made, the same either way. `fresh` runs the
 * measure whatever the store holds and keeps nothing: for a test of the measure itself.
 */
export function measured<A, R>(measure: Measure<A, R>, args: A, fresh = false): R {
  if (mode === 'off' || fresh) return measure.run(args);
  const count = (tally[measure.name] ??= [0, 0]);
  const key = keyOf(measure, args);
  const found = kept(key);
  if (mode === 'use' && found !== null) {
    count[0]++;
    const now = new Date();
    ifThere(() => utimesSync(pathOf(key), now, now));
    return resultOf(found) as R;
  }
  const body = bodyOf(measure.run(args), `the result of ${measure.name}`);
  if (found !== null && found !== body) {
    throw new Error(
      `bake: the store holds another result of ${measure.name} for the same inputs ` +
        `(${pathOf(key)}): the measure reads something its key leaves out, or the file is ` +
        'wrong. Find which before clearing the store (npm run bake -- --clear-store)',
    );
  }
  if (found === null) keep(key, body);
  count[1]++;
  // What a later bake will be given, so a result that does not survive the file shows now.
  return resultOf(body) as R;
}

function files(): { path: string; size: number; used: number }[] {
  const folder = storeFolder();
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .flatMap((e) => {
      const path = join(e.parentPath, e.name);
      const held = ifThere(() => statSync(path));
      return held ? [{ path, size: held.size, used: held.mtimeMs }] : [];
    });
}

/** Removes the files used longest ago when the store is over its limit; says what it holds. */
export function pruneStore(): string {
  const all = files().toSorted((a, b) => a.used - b.used);
  let size = all.reduce((n, f) => n + f.size, 0);
  let removed = 0;
  if (size > STORE_LIMIT_MB * 2 ** 20) {
    for (const file of all) {
      if (size <= STORE_KEEP_MB * 2 ** 20) break;
      rmSync(file.path, { force: true });
      size -= file.size;
      removed++;
    }
  }
  return (
    `${all.length - removed} results, ${(size / 2 ** 20).toFixed(0)} MB, in ${storeFolder()}` +
    (removed ? ` (${removed} used longest ago were removed)` : '')
  );
}

/** Empties the store. */
export function clearStore(): void {
  rmSync(storeFolder(), { recursive: true, force: true });
}
