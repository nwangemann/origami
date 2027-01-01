// Route paths.
export const ROUTES = {
  home: '/',
  fold: '/fold/:id',
  credits: '/credits',
  /** The chooser: a finished model in the hand; `?model=<id>` names the one in sight. */
  choose: '/choose',
  /** How to make a square from a sheet of printer paper. */
  square: '/square',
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
  hand: '/lab/hand',
  mark: '/lab/mark',
} as const;

/**
 * The router's base for the folder a site is served from (`/` or `/name/`): the folder without its
 * last slash, so nothing at the root. Every address the app makes or reads is then the page's own.
 */
export const routerBase = (siteBase: string): string => siteBase.replace(/\/$/, '');

/** A model's page as a sheet to print: its address with this in the query. */
export const PRINT_PARAM = 'print';

/** That query's value for the sheets of a class (`?print=class`). */
export const PRINT_CLASS = 'class';

/** A model's crease pattern: its address with this in the query. */
export const CREASES_PARAM = 'creases';

/** A model that folds itself, without words: its address with this in the query. */
export const WATCH_PARAM = 'watch';

/** The address where a model folds itself. */
export const watchAddress = (id: string): string =>
  `${ROUTES.fold.replace(':id', encodeURIComponent(id))}?${WATCH_PARAM}`;

/** The address of a model's crease pattern. */
export const creasesAddress = (id: string): string =>
  `${ROUTES.fold.replace(':id', encodeURIComponent(id))}?${CREASES_PARAM}`;

/** The address of a model's printed page. */
export const printAddress = (id: string): string =>
  `${ROUTES.fold.replace(':id', encodeURIComponent(id))}?${PRINT_PARAM}`;

/** The address of a model's sheets for a class. */
export const classAddress = (id: string): string => `${printAddress(id)}=${PRINT_CLASS}`;
