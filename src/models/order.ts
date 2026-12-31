// The order of the list of models: the hand-picked favorites first, as `favorites.ts` lists them.
// The order of the rest nobody writes: simple before patient, short before long, fewer steps first,
// then by name. Pure, so a script can sort as the page does.
import { FAVORITES } from './favorites.ts';

/** What the order reads of a model. */
export interface MenuFacts {
  id: string;
  title: string;
  difficulty: number;
  minutes: number;
  /** Its number of steps (`steps.json`, which the bake writes). */
  steps: number;
}

/** A model's place among the favorites; the end of them for any other. */
const placeOf = (id: string): number => {
  const at = FAVORITES.indexOf(id);
  return at < 0 ? FAVORITES.length : at;
};

/** Compares two models for the list. */
export const byMenuOrder = (a: MenuFacts, b: MenuFacts): number =>
  placeOf(a.id) - placeOf(b.id) ||
  a.difficulty - b.difficulty ||
  a.minutes - b.minutes ||
  a.steps - b.steps ||
  a.title.localeCompare(b.title, 'en');
