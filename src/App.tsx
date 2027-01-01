import { lazy, Suspense, useEffect } from 'react';
import { Route, Switch, useLocation, useSearch } from 'wouter';
import { askTwice, MissingChunk } from './askTwice.ts';
import { siteOf } from './modelSites.ts';
import { pageTitle, tabTitle } from './pageTitles.ts';
import {
  CREASES_PARAM,
  LAB_ROUTES,
  PRINT_CLASS,
  PRINT_PARAM,
  ROUTES,
  WATCH_PARAM,
} from './routes.ts';
import { useOpeningGround } from './stills/index.ts';
import { watchArrivals } from './ui/arrival.ts';
import { watchLeaving } from './ui/leaving.ts';
import { CreditsFrame } from './ui/CreditsFrame.tsx';
import { ErrorBoundary } from './ui/ErrorBoundary.tsx';
import { Landing } from './ui/Landing.tsx';
import { Notice, WaitPage } from './ui/Notice.tsx';
import { SoundWay } from './ui/SoundWay.tsx';
import { SceneRoot } from './ui/SceneRoot.tsx';
import { askForScene } from './ui/scenes.ts';
import { chooserPage } from './ui/chooserCode.ts';
import { TutorialPage } from './ui/tutorialCode.ts';
import { TutorialShell } from './ui/TutorialShell.tsx';
import { catalogEntry } from './ui/useModel.ts';

// Before any lazy page has loaded.
watchArrivals();
watchLeaving();

// Written inline so the build drops the lab chunk.
const Lab = import.meta.env.DEV
  ? lazy(() => import('./lab/Lab.tsx').then((m) => ({ default: m.Lab })))
  : null;

const LabSheet = import.meta.env.DEV
  ? lazy(() => import('./lab/Sheet.tsx').then((m) => ({ default: m.Sheet })))
  : null;

const LabHand = import.meta.env.DEV
  ? lazy(() => import('./lab/Hand.tsx').then((m) => ({ default: m.Hand })))
  : null;

const LabMark = import.meta.env.DEV
  ? lazy(() => import('./lab/MarkSheet.tsx').then((m) => ({ default: m.MarkSheet })))
  : null;

const Credits = lazy(() =>
  askTwice(() => import('./ui/Credits.tsx')).then((m) => ({ default: m.Credits })),
);

const PrintPage = lazy(() =>
  askTwice(() => import('./print/PrintPage.tsx')).then((m) => ({ default: m.PrintPage })),
);

const CreasePage = lazy(() =>
  askTwice(() => import('./print/CreasePage.tsx')).then((m) => ({ default: m.CreasePage })),
);

const SquarePage = lazy(() =>
  askTwice(() => import('./print/SquarePage.tsx')).then((m) => ({ default: m.SquarePage })),
);

/**
 * `/fold/:id`. Only a model the site has is worth the scene's code, and its printed page
 * (`?print`, for a class `?print=class`) and crease pattern (`?creases`) ask for no scene at all.
 */
function Fold({ id }: { id: string }) {
  const query = new URLSearchParams(useSearch());
  const print = query.has(PRINT_PARAM);
  const creases = query.has(CREASES_PARAM);
  const sheet = print || creases;
  useEffect(() => {
    if (!sheet && catalogEntry(id)) askForScene('tutorial');
  }, [id, sheet]);
  const ground = useOpeningGround(id, query.has(WATCH_PARAM) ? 'sheet' : undefined);
  if (sheet) {
    return (
      <Suspense fallback={<WaitPage />}>
        {creases ? (
          <CreasePage id={id} />
        ) : (
          <PrintPage id={id} forClass={query.get(PRINT_PARAM) === PRINT_CLASS} />
        )}
      </Suspense>
    );
  }
  return <TutorialPage fallback={<TutorialShell id={id} ground={ground} />} />;
}

/** The connection is named only when a chunk did not come. */
const pageNotice = (error: unknown) => (
  <Notice about={error instanceof MissingChunk ? 'page' : 'broke'} page />
);

/**
 * Every address shows something: a page, or a sentence and a way on. A failure that no page
 * caught ends here too, and a new address starts afresh. The scene lies beside the pages, not in
 * one, and outlives them.
 */
export function App() {
  const [address] = useLocation();
  // The page may have been sent for another address than the one now shown.
  useEffect(() => {
    document.title = tabTitle(pageTitle(address, (id) => siteOf(id)?.pageTitle));
  }, [address]);
  return (
    <>
      <ErrorBoundary resetKey={address} fallback={pageNotice}>
        <Routes />
      </ErrorBoundary>
      <SoundWay />
      <SceneRoot />
    </>
  );
}

function Routes() {
  return (
    <Switch>
      {LabSheet ? (
        <Route path={LAB_ROUTES.sheet}>
          <Suspense fallback={null}>
            <LabSheet />
          </Suspense>
        </Route>
      ) : null}
      {LabHand ? (
        <Route path={LAB_ROUTES.hand}>
          <Suspense fallback={null}>
            <LabHand />
          </Suspense>
        </Route>
      ) : null}
      {LabMark ? (
        <Route path={LAB_ROUTES.mark}>
          <Suspense fallback={null}>
            <LabMark />
          </Suspense>
        </Route>
      ) : null}
      {Lab ? (
        <Route path={LAB_ROUTES.lab}>
          <Suspense fallback={null}>
            <Lab />
          </Suspense>
        </Route>
      ) : null}
      <Route path={ROUTES.fold}>{({ id }) => <Fold id={id} />}</Route>
      <Route path={ROUTES.credits}>
        <Suspense fallback={<CreditsFrame />}>
          <Credits />
        </Suspense>
      </Route>
      <Route path={ROUTES.square}>
        <Suspense fallback={<WaitPage />}>
          <SquarePage />
        </Suspense>
      </Route>
      <Route path={ROUTES.choose}>{chooserPage()}</Route>
      <Route path={ROUTES.home}>
        <Landing />
      </Route>
      <Route>
        <Notice about="noPage" page />
      </Route>
    </Switch>
  );
}
