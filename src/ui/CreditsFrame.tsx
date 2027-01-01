import type { ReactNode, Ref } from 'react';
import { Lockup } from './Lockup.tsx';
import { GardenLink } from './TutorialShell.tsx';

/** The credits page's name: its title, and its way back's label for a screen reader. */
const PAGE = 'Credits';

/**
 * What the credits page always shows: the way back to the garden, the site's mark with its name on
 * the crease lattice, and the title. The build
 * renders it into the page itself (firstWords.tsx), the app shows it while the page's own chunk
 * is on its way, and the page puts its text inside it (Credits.tsx), all in the same place.
 */
export function CreditsFrame({
  heading,
  children,
}: {
  heading?: Ref<HTMLHeadingElement>;
  children?: ReactNode;
}) {
  return (
    <main className="credits">
      <nav className="credits-top" aria-label={PAGE}>
        <GardenLink />
      </nav>
      <article className="credits-page">
        <p className="credits-head">
          <Lockup size="medium" />
        </p>
        <h1 ref={heading} tabIndex={-1}>
          {PAGE}
        </h1>
        {children}
      </article>
    </main>
  );
}
