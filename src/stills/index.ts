// A model's opening stills: `fold-<id>-<shape>.webp` beside this file, the unfolded sheet on the
// stone as the model's page opens on it, small and soft, one a screen shape. The page's ground
// shows the one for its screen from the first frame, and the scene fades in over it in the same
// place (src/index.css, `.tutorial`). `npm run shots -- --set=stills` makes them
// (scripts/stills.mjs); a build stops on a published model without them.
//
// They are files the page asks for, as the list's pictures are (src/pictures/index.ts), and the
// same holds: not for modules the build renders in Node.
import { useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { passageOf } from '../state/passage.ts';
import { arrivedFromThePage } from '../ui/arrival.ts';
import { readAllProgress } from '../state/progress.ts';
import { STILL_VAR, stillFile, STEP_COUNTS_ID, openingKind } from './shapes.ts';
import { shapeNow, watchShapes } from './shapeNow.ts';

const urls = import.meta.glob<string>('./fold-*.webp', {
  eager: true,
  import: 'default',
  query: '?no-inline',
});

/** The address of a model's still for the screen as it is now. */
function stillUrl(id: string): string | undefined {
  return urls[`./${stillFile(id, shapeNow())}`];
}

/** What a model's page spreads on its main element for its ground until the scene shows. */
export interface Ground {
  style?: CSSProperties;
  /** Come to in a passage: the scene is in sight already, and the ground is clear over it. */
  'data-passage'?: '';
  /** Come to from another page of the site: no still, the scene comes through mist. */
  'data-mist'?: '';
  'data-ground'?: 'stone';
}

/**
 * Where a visit opens: on the unfolded sheet or the first step, which the still shows; on the
 * finished model, whose view is the pale sand and sky the plain ground already is; or further on,
 * close over the stone.
 */
export type Opening = ReturnType<typeof openingKind>;

/** Each model's number of steps, as the built page holds them; none on the development server. */
function stepCounts(): Record<string, number | undefined> {
  try {
    return JSON.parse(document.getElementById(STEP_COUNTS_ID)?.textContent ?? '{}') as Record<
      string,
      number | undefined
    >;
  } catch {
    return {};
  }
}

/** A model's number of steps before the model itself is known; 0 where the page does not say. */
export const stepCountOf = (id: string): number => stepCounts()[id] ?? 0;

/**
 * Where the address and the saved place say a visit opens, before the model itself is known: a
 * `?step=` from 1 wins, else the saved step. The built page says how many steps the model has;
 * where it does not (the development server), a finished model counts as further on.
 */
function openingOf(id: string): Opening {
  const linked = new URLSearchParams(location.search).get('step') ?? '';
  const k = /^\d+$/.test(linked) ? Number(linked) : 0;
  const saved = readAllProgress()[id];
  return openingKind(k, saved?.step ?? 0, saved?.finished === true, stepCounts()[id] ?? 0);
}

/**
 * The ground of a model's page: the still for the screen's shape where the visit opens on the
 * sheet (it follows a turned phone), the stone's own tone where it opens further on, and nothing
 * where it opens finished. `opening` is given once the model is known; before, the address and
 * the saved place decide.
 */
export function useOpeningGround(id: string, opening?: Opening): Ground {
  const guessed = useMemo(() => openingOf(id), [id]);
  // As the page mounted. The still is for a visit that opens on this address.
  const [came] = useState<Ground | null>(() =>
    passageOf() ? { 'data-passage': '' } : arrivedFromThePage() ? { 'data-mist': '' } : null,
  );
  const url = useSyncExternalStore(watchShapes, () => stillUrl(id) ?? '');
  return useMemo(() => {
    if (came) return came;
    const where = opening ?? guessed;
    if (where === 'later') return { 'data-ground': 'stone' };
    if (where === 'finished' || url === '') return {};
    return { style: { [STILL_VAR]: `url("${url}")` } as CSSProperties };
  }, [came, opening, guessed, url]);
}
