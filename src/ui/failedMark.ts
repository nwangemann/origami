/**
 * The attribute the page's own script (scripts/page-shell.ts) puts on a `<link>` whose file did
 * not come. "Try again" reads it (src/ui/notices.ts). Nothing else belongs in this file: the build
 * reads it too.
 */
export const FAILED_MARK = 'data-failed';
