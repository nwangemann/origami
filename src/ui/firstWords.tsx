// What each page opens with, before the app has arrived. Only the build reads this
// (scripts/page-shell.ts): it renders these, the app's own components, into index.html.
import { Router } from 'wouter';
import { published } from '../models/index.ts';
import { routerBase } from '../routes.ts';
import { LANDING } from '../design/pages.ts';
import { carryOnOf } from './chooserWords.ts';
import { CreditsFrame } from './CreditsFrame.tsx';
import { LandingCard, LandingFrame, LandingReady, LandingTitle } from './LandingFrame.tsx';
import { NOTICES, TRY_AGAIN } from './notices.ts';
import { TutorialShell } from './TutorialShell.tsx';
import { WaitSign } from './WaitSign.tsx';

/** The models the site has. */
export const ids = published.map((e) => e.id);

/** Each model's number of steps, counted from its script as this file is read. */
export const stepCounts: Record<string, number> = Object.fromEntries(
  await Promise.all(
    published.map(async (e) => [e.id, (await e.load()).definition.script().steps.length] as const),
  ),
);

/** The link among the words is the site's own, as in `tutorial` below. */
export const landing = (siteBase: string) => (
  <Router base={routerBase(siteBase)} ssrPath="/">
    <LandingFrame>
      <LandingCard>
        <LandingTitle steps={stepCounts[LANDING.modelId] ?? 0}>
          <WaitSign />
        </LandingTitle>
        <div className="landing-actions">
          {/* Begin's room, so that what stands under it on an upright phone stays where it is. */}
          <span className="ctl-main landing-begin is-to-come" aria-hidden="true" />
          <LandingReady />
        </div>
      </LandingCard>
    </LandingFrame>
  </Router>
);

/** What `carryOn` has in the step's place. */
export const STEP_MARK = '#';

/**
 * Each model's way back into it from the garden, for a visitor who left it part way: the page's own
 * script puts it, with the step, where the others are told what to have at hand.
 */
export const carryOn: Record<string, string> = Object.fromEntries(
  ids.map((id) => [id, carryOnOf(id, STEP_MARK)]),
);

/**
 * The same for every model. The link asks its router for an address, and Node has none; the
 * router is given the folder the site is served from, so the link leads to the site's own garden
 * before the app has arrived as well as after.
 */
export const tutorial = (siteBase: string) => (
  <Router base={routerBase(siteBase)} ssrPath="/">
    <TutorialShell id={ids[0] ?? ''} />
  </Router>
);

/** The credits page's way back and title; the link is the site's own, as above. */
export const credits = (siteBase: string) => (
  <Router base={routerBase(siteBase)} ssrPath="/">
    <CreditsFrame />
  </Router>
);

/**
 * What a page says when its script never arrives or cannot run. Nothing here can run either: the
 * way on is a link to the page's own address, which loads it again.
 */
export const failed = (
  <main className="tutorial-notice">
    <p role="alert">{NOTICES.entry.words}</p>
    <a className="ctl-quiet" href="">
      {TRY_AGAIN}
    </a>
  </main>
);
