// The pattern printed on the paper: which one the visitor has chosen, kept on the device, and how
// far it has come up on the paper in view. The stills a page opens on show plain paper, so the
// print waits until the scene stands in the still's place and then comes up; a change of pattern
// goes out and comes back in the same way.
import { create } from 'zustand';
import { PATTERN } from '../design/pages.ts';
import type { PrintInk } from '../models/site.ts';
import { siteOf } from '../modelSites.ts';
import { keepDrawing, requestRedraw } from './redraw.ts';
import { useStage } from './stage.ts';
import { tierSettled } from './tier.ts';

export type Pattern = keyof typeof PATTERN.shapes;

export const PATTERNS = Object.keys(PATTERN.shapes) as Pattern[];

/** What the chooser keeps on the device while a pattern is chosen. */
const PATTERN_KEY = 'origami:v1:pattern';

/** Storage that is blocked, and a name no longer known, read as plain paper. */
function kept(): Pattern | null {
  try {
    const name = localStorage.getItem(PATTERN_KEY);
    return PATTERNS.find((p) => p === name) ?? null;
  } catch {
    return null;
  }
}

export const usePattern = create<{ chosen: Pattern | null }>(() => ({ chosen: kept() }));

export function choosePattern(chosen: Pattern | null): void {
  usePattern.setState({ chosen });
  requestRedraw();
  try {
    if (chosen) localStorage.setItem(PATTERN_KEY, chosen);
    else localStorage.removeItem(PATTERN_KEY);
  } catch {
    // Not kept: it holds for this visit.
  }
}

/** The ink of a pattern on a model; null where the pattern is not offered on it. */
export function printInk(id: string, pattern: Pattern): PrintInk | null {
  const ink = siteOf(id)?.prints[pattern] ?? 'none';
  return ink === 'none' ? null : ink;
}

/** The patterns offered on a model. */
export const patternsOf = (id: string): Pattern[] =>
  PATTERNS.filter((p) => printInk(id, p) !== null);

const print = { pattern: null as Pattern | null, amount: 0, stoodAt: Infinity, at: 0 };

/**
 * From a paper's frame: the pattern to draw and how far it has come up. It runs on the time since
 * it was last asked, so several papers in one frame move it no faster than one.
 */
export function stepPrint(): Readonly<{ pattern: Pattern | null; amount: number }> {
  const now = performance.now();
  const dt = Math.min(0.1, (now - print.at) / 1000);
  print.at = now;
  // Told on plain paper too, so that a pattern first chosen later comes up at once.
  if (print.stoodAt === Infinity && tierSettled() && useStage.getState().drew) print.stoodAt = now;
  const { chosen } = usePattern.getState();
  if (print.pattern !== chosen) {
    print.amount = print.pattern ? Math.max(0, print.amount - dt / PATTERN.goSeconds) : 0;
    if (print.amount === 0) print.pattern = chosen;
    keepDrawing();
  } else if (chosen && print.amount < 1) {
    if (now - print.stoodAt >= PATTERN.waitSeconds * 1000) {
      print.amount = Math.min(1, print.amount + dt / PATTERN.comeSeconds);
    }
    keepDrawing();
  }
  return print;
}
