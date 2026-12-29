// The page's own load milestones: one `performance.mark('o:<name>')` each, the first time the page
// reaches it. They stay in the browser's performance timeline, where the developer tools show them
// and `npm run load:report` reads them; nothing is sent anywhere.

export type Milestone =
  /** The code of the garden and its canvas has arrived and run. */
  | 'scene-chunk'
  /** The code of the paper has arrived and run (a chunk of its own). */
  | 'paper-chunk'
  /** The model is compiled and its motions are in place. */
  | 'model-ready'
  /** The first render of the whole scene has made its draw calls, still hidden. */
  | 'first-draw'
  /** The quality tier is chosen; the mark's detail names it. */
  | 'tier'
  /** The canvas stops being hidden. */
  | 'stage-shown'
  /** The landing's sequence begins, and its scene starts to fade in. */
  | 'landing-shown';

const reached = new Set<Milestone>();

/** Marks a milestone the first time it is reached in a page visit. */
export function milestone(name: Milestone, detail?: unknown): void {
  if (reached.has(name)) return;
  reached.add(name);
  performance.mark(`o:${name}`, { detail });
}
