// What the page needs to know of its canvas: whether the scene has been drawn, and whether the
// browser has taken its WebGL context away (phones do, under memory pressure or in a sleeping tab).
import { create } from 'zustand';
import { atEndOf } from './visit.ts';

export const useStage = create<{ drew: boolean; lost: boolean; broke: boolean }>(() => ({
  drew: false,
  lost: false,
  broke: false,
}));

/** A frame threw while it was drawn: the scene is over, and the page says so. */
export const stageBroke = (): void => useStage.setState({ broke: true });

/** The whole scene has made its first draw calls. */
export const stageDrew = (): void => useStage.setState({ drew: true });

// The page that showed the scene has left: the next has yet to be drawn.
atEndOf('visit', () => useStage.setState({ drew: false }));

/**
 * The canvas has gone: the next one has its context and no fault. Whether it has drawn is the
 * visit's to say: React's development check runs this once on a living canvas.
 */
export const stageGone = (): void => useStage.setState({ lost: false, broke: false });

/** The browser took the context away, or gave it back. */
export const stageLost = (lost: boolean): void => useStage.setState({ lost });
