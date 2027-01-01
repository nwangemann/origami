import type { ReactNode, Ref } from 'react';
import { Link } from 'wouter';
import { ROUTES } from '../routes.ts';
import { SITE_LINE, SITE_NAME } from '../siteName.ts';
import { Mark } from './Mark.tsx';

/** The landing's ground: everything on the page lies in it. */
interface FrameProps {
  children: ReactNode;
  open?: boolean;
  /** Come to in a passage: the words come as the last page's go (src/index.css). */
  passage?: boolean;
}

export function LandingFrame({ children, open = false, passage = false }: FrameProps) {
  // Until the scene is `open` the ground shows a still of the view it opens on.
  return (
    <main className={open ? 'landing is-open' : 'landing'} data-passage={passage ? '' : undefined}>
      {/* Where the sheet of words has no room for the mark, it stands in the screen's corner. */}
      <span className="landing-corner">
        <Mark />
      </span>
      {children}
    </main>
  );
}

/**
 * The first page's words and its way on, as one thing: on a wide screen a sheet of washi at the
 * foot of the picture, the words at the left and Begin at the right; on an upright phone a column
 * on the pale sand, with no sheet of its own (src/index.css).
 */
export function LandingCard({ children }: { children: ReactNode }) {
  return <div className="landing-card">{children}</div>;
}

/** What to have at hand; the paper's words lead to how to make a square. */
export function LandingReady() {
  return (
    <p className="landing-ready">
      <span>
        Have a <Link href={ROUTES.square}>square of paper</Link> ready.
      </span>{' '}
      <span>One sheet. No scissors, no glue.</span>
    </p>
  );
}

export type Ink = keyof typeof INK;

interface TitleProps {
  ref?: Ref<HTMLHeadingElement>;
  /** The steps of the model that folds itself: one tick each on the scale under the name. */
  steps?: number;
  /** The step that model is on, from 1; 0 before its first. */
  at?: number;
  /**
   * An upright phone's inscription: it stands on the first view and over the crane at rest, leaves
   * as the camera starts down (`again`: having come back for it), and is gone while the paper
   * folds; `out` goes with the scene before a replay.
   */
  ink?: Ink;
  /** A line under the name: the waiting line, or a notice. */
  children?: ReactNode;
}

const INK = {
  stands: 'landing-ink',
  leaves: 'landing-ink is-leaving',
  again: 'landing-ink is-again',
  out: 'landing-ink is-out',
  gone: 'landing-ink is-gone',
} as const;

const tick = (i: number, at: number): string | undefined =>
  i + 1 < at ? 'is-done' : i + 1 === at ? 'is-now' : undefined;

/**
 * The site's mark and its name, small and wide, with a scale that has a tick for each step of the
 * crane, and a line that says what the site is for: the head of the first page's sheet of words
 * (`LandingCard`), the mark as high as the sheet's words. On an upright phone the mark stands
 * beside the name and its scale, and on its first view the name is also in ink in the sky, as on a
 * hanging scroll.
 */
export function LandingTitle({ ref, children, steps = 0, at = 0, ink = 'stands' }: TitleProps) {
  return (
    <header className="landing-title">
      <span className={INK[ink]} aria-hidden="true" />
      <div className="landing-name">
        <span className="landing-mark">
          <Mark />
        </span>
        <h1 ref={ref}>{SITE_NAME}</h1>
        <p className="landing-scale" aria-hidden="true">
          <span className="landing-ticks">
            {Array.from({ length: steps }, (_, i) => (
              <i key={i} className={tick(i, at)} />
            ))}
          </span>
          {steps > 0 ? <span>{steps} steps</span> : null}
        </p>
        <p className="landing-line">{SITE_LINE}</p>
      </div>
      {children}
    </header>
  );
}
