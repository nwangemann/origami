// Read by the page before the app has arrived (scripts/page-shell.ts) as well as by the app, so
// it imports nothing.

/** What the landing keeps on the device once its fold has been seen. */
export const SEEN_KEY = 'origami:v1:seen';

/**
 * The class the document carries when the first page opens on the crane at rest: a returning
 * visitor, or one who asks for reduced motion. The style sheet picks the still by it.
 */
export const AT_REST_CLASS = 'opens-at-rest';
