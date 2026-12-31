import { WAIT } from './design/pages.ts';

/**
 * A chunk asked for a second time when the first request fails: one dropped answer on a poor line
 * is then not the end of a page. The second failure is the caller's.
 */
export function askTwice<T>(ask: () => Promise<T>): Promise<T> {
  return ask()
    .catch(() => new Promise<void>((later) => setTimeout(later, WAIT.askAgainMs)).then(ask))
    .catch((cause: unknown) => {
      throw new MissingChunk('a chunk could not be loaded', { cause });
    });
}

/** A chunk that did not come, asked for twice: the one failure the network may be behind. */
export class MissingChunk extends Error {}
