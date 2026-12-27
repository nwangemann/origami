import { useCameraView } from '../state/camera.ts';
import type { MouseEvent, Ref } from 'react';
import { Link } from 'wouter';
import { passageOf } from '../state/passage.ts';
import { landingView } from '../state/landing.ts';
import type { Ground } from '../stills/index.ts';
import { ROUTES } from '../routes.ts';
import { opensHere, useLeaveTo } from './leaveTo.ts';
import { catalogEntry, modelNow } from './useModel.ts';
import { WaitSign } from './WaitSign.tsx';

/**
 * The link back to the garden, wherever the tutorial shows it. The garden's own model goes there
 * in a passage, any other through mist (`leaveTo.ts`).
 */
export function GardenLink() {
  const leaveTo = useLeaveTo();
  const onClick = (e: MouseEvent<HTMLAnchorElement>): void => {
    // A passage that still runs is turned round as the page goes (`usePassage`).
    if (!opensHere(e) || passageOf()) return;
    e.preventDefault();
    const id = /\/fold\/([^/]+)\/?$/.exec(location.pathname)?.[1];
    const model = id === undefined ? undefined : modelNow(id);
    leaveTo(ROUTES.home, model ?? null, landingView('garden'));
  };
  return (
    <Link href="/" state={landingView('garden')} className="tutorial-link" onClick={onClick}>
      {/* The typeface's Latin file has ↑ and not ←: the stylesheet lays it on its side. */}
      <span className="tutorial-back" aria-hidden="true">
        ↑
      </span>
      Garden
    </Link>
  );
}

/** The tutorial's top row. */
export function TutorialTop({ ref }: { ref?: Ref<HTMLElement> }) {
  // While a fold's paper passes the link's corner the link steps back (the stylesheet says how).
  const back = useCameraView((s) => s.under);
  return (
    <nav className="tutorial-top" aria-label="Tutorial" ref={ref} data-back={back || undefined}>
      <GardenLink />
    </nav>
  );
}

/**
 * The tutorial until its model is ready: the ground, the way back and the waiting line, nothing at
 * all for an address that names no model. The build renders it into the page itself (firstWords.tsx).
 * `ground` is the page's ground until the scene shows (src/stills/index.ts), which the app passes.
 */
export function TutorialShell({ id, ground }: { id: string; ground?: Ground }) {
  if (!catalogEntry(id)) return null;
  return (
    <main className="tutorial" aria-busy="true" {...ground}>
      <TutorialTop />
      <WaitSign />
    </main>
  );
}
