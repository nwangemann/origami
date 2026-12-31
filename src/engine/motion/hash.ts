// The key a baked file is written under: a stable hash of everything a
// model's solves depend on. `npm run bake` writes it, and the scripts and the development lab
// compare it to tell a file that no longer fits its model. The production page does not take it:
// the build refuses a stale bake, so the page trusts the file.
//
// Inputs, serialized in a fixed order:
//   - the format and solver versions (`BAKED_FORMAT`, `SOLVER_VERSION`);
//   - every engine constant (`constants.ts`), so a changed threshold, stiffness or frame count
//     invalidates every solve;
//   - the own numbers of every guide the model plays (`Guide.numbers`);
//   - the compiled model: sheet, facets, creases, final leaves, every state (transforms, ranks,
//     angles) and every step's phases (op, transition, solve hints, overlap). Words and looks that
//     cannot change a solve are left out: titles, meta, step text and tips, views, helpers and the
//     engine's notes.
// The model's numbers are written as whole steps of `STEP`, so the last bits of a sine, which differ
// between browsers and platforms, do not change the key: 1e-16 reads as the 0 it stands for, and
// because the step is a power of two, a half, a quarter or a whole degree lies in the middle of
// one, never on the edge between two. The constants are written with 12 significant digits, since
// some are smaller than a step.
import * as CONSTANTS from '../constants.ts';
import { SOLVER_VERSION } from '../constants.ts';
import type { Model } from '../types.ts';
import { BAKED_FORMAT } from './baked.ts';
import { GUIDES } from './guides.ts';

/** Object keys that never change a solve. */
const SKIP = new Set(['title', 'meta', 'text', 'tip', 'view', 'altView', 'helpers', 'warnings']);

/**
 * A 64-bit string hash (two 32-bit multiply–xor lanes, after cyrb53), as 16 hex digits. Not
 * cryptographic: it only has to change when its input changes.
 */
export function hashString(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return hex(h2) + hex(h1);
}

const hex = (n: number): string => (n >>> 0).toString(16).padStart(8, '0');

/** The step the model's numbers are written in: about 1e-9 of the sheet, or of a degree. */
const STEP = 2 ** -30;

const significant = (x: number): string => x.toPrecision(12);
/** Whole steps of `STEP`; adding 0 turns −0 into 0. */
const stepped = (x: number): string => String(Math.round(x / STEP) + 0);

/**
 * Appends a value's canonical text: sorted object keys, Map entries sorted by key, numbers as
 * `text` writes them.
 */
function write(value: unknown, text: (x: number) => string, out: string[]): void {
  if (value === null || value === undefined) {
    out.push('_');
  } else if (typeof value === 'number') {
    out.push(Number.isFinite(value) ? text(value) : String(value));
  } else if (typeof value === 'string') {
    out.push(JSON.stringify(value));
  } else if (typeof value === 'boolean') {
    out.push(value ? 'T' : 'F');
  } else if (Array.isArray(value) || ArrayBuffer.isView(value)) {
    out.push('[');
    for (const v of Array.from(value as ArrayLike<unknown>)) {
      write(v, text, out);
      out.push(',');
    }
    out.push(']');
  } else if (value instanceof Map) {
    out.push('M{');
    const entries = [...value.entries()].toSorted((a, b) => (a[0] < b[0] ? -1 : 1));
    for (const [k, v] of entries) {
      write(k, text, out);
      out.push(':');
      write(v, text, out);
      out.push(',');
    }
    out.push('}');
  } else if (typeof value === 'object') {
    out.push('{');
    for (const k of Object.keys(value).toSorted()) {
      if (SKIP.has(k)) continue;
      out.push(k, ':');
      write((value as Record<string, unknown>)[k], text, out);
      out.push(',');
    }
    out.push('}');
  } else {
    out.push('?');
  }
}

/** The text the model hash is taken over (exported for inspection). */
export function hashInput(model: Model): string {
  const out: string[] = [`origami-solve format ${BAKED_FORMAT} solver ${SOLVER_VERSION};`];
  write({ ...CONSTANTS }, significant, out);
  const played = new Set(
    model.steps.flatMap((s) =>
      s.phases.map(({ transition: t }) => (t.kind === 'guided' ? t.guide : null)),
    ),
  );
  for (const guide of GUIDES)
    if (guide.numbers && played.has(guide.name)) write({ ...guide.numbers }, significant, out);
  out.push(';');
  write(model, stepped, out);
  return out.join('');
}

/** The key of a model's solved motions: a baked file with another key is stale. */
export const modelHash = (model: Model): string => hashString(hashInput(model));
