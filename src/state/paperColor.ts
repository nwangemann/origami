// The color of the paper: the model's own, or one the visitor has chosen for every model, kept on
// the device. The colored side takes the choice; a side that is washi stays washi, and a model with
// two colored sides keeps its second color. The stills a page opens on show each model's own color,
// so the choice waits until the scene stands in the still's place and then comes up, and a change
// of color crosses from the one to the other. `?paper=<name>` in the address a visit opens on sets
// the color for that visit without keeping it.
import { create } from 'zustand';
import { PAPER_COLOR } from '../design/pages.ts';
import { kami, palette } from '../design/tokens.ts';
import type { ModelMeta } from '../engine/types.ts';
import { keepDrawing, requestRedraw } from './redraw.ts';
import { useStage } from './stage.ts';
import { tierSettled } from './tier.ts';

export type PaperColor = keyof typeof PAPER_COLOR.offered;

export const PAPER_COLORS = Object.keys(PAPER_COLOR.offered) as PaperColor[];

const named = (name: string | null): PaperColor | null =>
  PAPER_COLORS.find((n) => n === name) ?? null;

/** What the chooser keeps on the device while a color is chosen. */
const COLOR_KEY = 'origami:v1:paper-color';

/** Storage that is blocked, and a name no longer known, read as the model's own color. */
function kept(): PaperColor | null {
  const asked =
    typeof location === 'undefined'
      ? null
      : named(new URLSearchParams(location.search).get('paper'));
  if (asked) return asked;
  try {
    return named(localStorage.getItem(COLOR_KEY));
  } catch {
    return null;
  }
}

/** `chosen`: the visitor's color. `own`: how many pages in view keep every paper in its own. */
export const usePaperColor = create<{ chosen: PaperColor | null; own: number }>(() => ({
  chosen: kept(),
  own: 0,
}));

const wantedOf = (s: { chosen: PaperColor | null; own: number }): PaperColor | null =>
  s.own > 0 ? null : s.chosen;

/** The color the paper in view takes: the one chosen, or none where a page keeps its own. */
export const usePaperWanted = (): PaperColor | null => usePaperColor(wantedOf);

export function choosePaperColor(chosen: PaperColor | null): void {
  usePaperColor.setState({ chosen });
  requestRedraw();
  try {
    if (chosen) localStorage.setItem(COLOR_KEY, chosen);
    else localStorage.removeItem(COLOR_KEY);
  } catch {
    // Not kept: it holds for this visit.
  }
}

/** The two sides of a model's paper in the color chosen; its own where none is. */
export function paperOf(
  meta: Pick<ModelMeta, 'colorFront' | 'colorBack'>,
  chosen: PaperColor | null,
): { front: string; back: string } {
  const { colorFront: front, colorBack: back } = meta;
  if (!chosen) return { front, back };
  const hex = kami[chosen];
  if (front === palette.washi) return { front, back: hex };
  return { front: hex, back: back === front ? hex : back };
}

/**
 * While a page holds it, the paper shows each model's own color whatever is chosen (the first
 * page). The color crosses over as the hold begins and ends; the answer lets go.
 */
export function holdOwnColor(): () => void {
  usePaperColor.setState((s) => ({ own: s.own + 1 }));
  requestRedraw();
  return () => {
    usePaperColor.setState((s) => ({ own: s.own - 1 }));
    requestRedraw();
  };
}

const dye = {
  from: null as PaperColor | null,
  to: null as PaperColor | null,
  mix: 1,
  stoodAt: Infinity,
  at: 0,
};

const wanted = (): PaperColor | null => wantedOf(usePaperColor.getState());

/**
 * From a paper's frame: the color the paper leaves, the one it takes, and how far it has come,
 * 0 to 1. It runs on the time since it was last asked, so several papers in one frame move it no
 * faster than one. A color chosen while another is still coming waits for it, so the paper never
 * jumps.
 */
export function stepPaperColor(): Readonly<{
  from: PaperColor | null;
  to: PaperColor | null;
  mix: number;
}> {
  const now = performance.now();
  const dt = Math.min(0.1, (now - dye.at) / 1000);
  dye.at = now;
  if (dye.stoodAt === Infinity) {
    if (tierSettled() && useStage.getState().drew) dye.stoodAt = now;
    // Until the scene stands, and for the wait after, the paper is as its still shows it.
    if (wanted()) keepDrawing();
    return dye;
  }
  if (dye.mix < 1) {
    dye.mix = Math.min(1, dye.mix + dt / PAPER_COLOR.comeSeconds);
    keepDrawing();
    return dye;
  }
  const chosen = wanted();
  if (dye.to !== chosen) {
    if (now - dye.stoodAt < PAPER_COLOR.waitSeconds * 1000) {
      keepDrawing();
      return dye;
    }
    dye.from = dye.to;
    dye.to = chosen;
    dye.mix = 0;
    keepDrawing();
  }
  return dye;
}
