// The menu of models, from what each one declares: the list's own order (`menuIds`), its kind
// (`site.ts`), level and minutes (`meta.ts`) and number of steps (the bake).
import { menuIds, siteOf, stepsOf } from '../modelSites.ts';
import { FAVORITES } from '../models/favorites.ts';
import { KINDS, type Kind } from '../models/kinds.ts';
import { nameOf } from './chooserWords.ts';

/** One model in the menu. */
export interface Entry {
  id: string;
  title: string;
  kind: Kind;
  /** 1 simple, 2 some care, 3 patient. */
  level: 1 | 2 | 3;
  minutes: number;
  steps: number;
}

/** The menu, in the list's order. */
export const ENTRIES: readonly Entry[] = menuIds.flatMap((id) => {
  const site = siteOf(id);
  if (!site) return [];
  const { difficulty, minutes } = site.meta;
  return [
    { id, title: nameOf(id), kind: site.kind, level: difficulty, minutes, steps: stepsOf(id) },
  ];
});

/** A group of the menu: the favorites, or a kind. */
export type GroupId = 'favorites' | Kind;

export interface Group {
  id: GroupId;
  title: string;
  entries: readonly Entry[];
}

const isFavorite = (e: Entry): boolean => FAVORITES.includes(e.id);

/**
 * The favorites, then the rest by kind, each group in the menu's order. A model stands in one group
 * only; a group with no model is left out.
 */
export const GROUPS: readonly Group[] = [
  { id: 'favorites' as const, title: 'Favorites', entries: ENTRIES.filter(isFavorite) },
  ...KINDS.map(({ id, title }) => ({
    id,
    title,
    entries: ENTRIES.filter((e) => e.kind === id && !isFavorite(e)),
  })),
].filter((g) => g.entries.length > 0);

/** The group a model stands in. */
export const groupOf = (id: string): GroupId | undefined =>
  GROUPS.find((g) => g.entries.some((e) => e.id === id))?.id;

/** The levels the menu has, for the key to their marks. */
export const LEVELS: readonly Entry['level'][] = [
  ...new Set(ENTRIES.map((e) => e.level)),
].toSorted();

/** The entry `by` places on from `id` in the menu's order, round its ends. */
export function stepFrom(id: string, by: number): Entry | undefined {
  const at = ENTRIES.findIndex((e) => e.id === id);
  const n = ENTRIES.length;
  return at < 0 ? undefined : ENTRIES[(((at + by) % n) + n) % n];
}

/** The first model whose name, or a word of it, begins with `typed`; else one that holds it. */
export function findModel(typed: string): string | undefined {
  const names = ENTRIES.map((e) => [e.id, e.title.toLowerCase()] as const);
  return (names.find(([, t]) => t.startsWith(typed)) ??
    names.find(([, t]) => t.split(/[\s-]+/).some((word) => word.startsWith(typed))) ??
    names.find(([, t]) => t.includes(typed)))?.[0];
}
