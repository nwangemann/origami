// Route paths.
export const ROUTES = {
  home: '/',
  fold: '/fold/:id',
  credits: '/credits',
  /** The chooser: a finished model in the hand; `?model=<id>` names the one in sight. */
  choose: '/choose',
} as const;

/** The name of the chooser's model in its address. */
export const CHOOSE_MODEL = 'model';

/** The chooser's address with this model in sight. */
export const chooseAddress = (id: string): string =>
  `${ROUTES.choose}?${CHOOSE_MODEL}=${encodeURIComponent(id)}`;

/** The development lab's: no build has them. */
export const LAB_ROUTES = {
  lab: '/lab',
  sheet: '/lab/sheet',
} as const;

/**
 * The router's base for the folder a site is served from (`/` or `/name/`): the folder without its
 * last slash, so nothing at the root. Every address the app makes or reads is then the page's own.
 */
export const routerBase = (siteBase: string): string => siteBase.replace(/\/$/, '');
