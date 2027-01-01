// The sentences the site says when something is missing or fails, and the way on each offers.
import { MissingChunk } from '../askTwice.ts';
import { WAIT } from '../design/pages.ts';
import { FAILED_MARK } from './failedMark.ts';

export interface NoticeWords {
  words: string;
  /** A button that loads the page again: the cure for a lost connection and for a stale tab. */
  again: boolean;
  /** The link back to the garden. */
  garden: boolean;
  /**
   * Nothing is at the address: as a whole page the notice is the site's own blank page, the mark
   * and the name over its words, on the crease lattice.
   */
  blank?: boolean;
}

// Where a file did not come, the cause may be the connection or a release that has replaced the
// file since the page was opened: "Try again" comes first, as it cures both.
export const NOTICES = {
  noPage: { words: 'There is no page at this address.', again: false, garden: true, blank: true },
  noModel: { words: 'There is no model by that name.', again: false, garden: true, blank: true },
  model: {
    words: 'This model could not be opened. Try again, or check your connection.',
    again: true,
    garden: true,
  },
  page: {
    words: 'The page did not load. Try again, or check your connection.',
    again: true,
    garden: false,
  },
  /** A model's finished paper, asked for where the garden is in sight. */
  paper: {
    words: 'This model’s paper did not load. Try again, or check your connection.',
    again: true,
    garden: false,
  },
  /** The text on a model, asked for in the chooser. */
  about: {
    words: 'The words on this model did not load. Try again, or check your connection.',
    again: true,
    garden: false,
  },
  /** A page whose code is here and failed while running. */
  broke: { words: 'Something on this page failed.', again: true, garden: false },
  /** The scene's code is here and could not draw. */
  drawing: { words: 'The garden could not be drawn.', again: true, garden: false },
  /** The entry script did not come or cannot run: which of the two is not known. */
  entry: { words: 'The page did not load.', again: true, garden: false },
  scene: {
    words: 'The garden did not load. Try again, or check your connection.',
    again: true,
    garden: false,
  },
  lost: {
    words: 'The garden stopped drawing. Try again to bring it back.',
    again: true,
    garden: false,
  },
  noWebgl: {
    words:
      'This browser cannot draw the paper. Try a newer browser, or turn on hardware acceleration.',
    again: false,
    garden: false,
  },
  slow: { words: 'This is taking a while.', again: true, garden: false },
} as const satisfies Record<string, NoticeWords>;

export type NoticeKind = keyof typeof NOTICES;

/** The line shown while the scene is on its way. */
export const WAITING = 'Setting out the paper…';

export const TRY_AGAIN = 'Try again';

/** One address asked for afresh, past every cache, and read to its end. */
const askAfresh = (url: string): Promise<unknown> =>
  fetch(url, { cache: 'reload', signal: AbortSignal.timeout(WAIT.askAfreshMs) }).then((answer) =>
    answer.arrayBuffer(),
  );

/**
 * Loads the page again, at the same address (a tutorial keeps its step). Safari keeps a preload
 * that failed, and answers every later ask for that address from it, across a reload: so each
 * address whose preload failed in this page is first asked for plainly, which replaces what Safari
 * kept. Whether those asks succeed or not, the page then loads again.
 */
export function loadAgain(): void {
  const failed = [...document.querySelectorAll<HTMLLinkElement>(`link[${FAILED_MARK}]`)];
  const addresses = [...new Set(failed.map((link) => link.href))];
  void Promise.allSettled(addresses.map(askAfresh)).then(() => location.reload());
}

/** Whether this browser can make the kind of canvas the scene draws on. */
export function canDraw(): boolean {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null;
  } catch {
    return false;
  }
}

/**
 * Why a scene failed, as a notice: a browser without WebGL is told so, and the connection is
 * named only when a chunk did not come.
 */
export const sceneNotice = (error: unknown): NoticeKind =>
  !canDraw() ? 'noWebgl' : error instanceof MissingChunk ? 'scene' : 'drawing';
