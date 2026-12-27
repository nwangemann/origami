// What a model is: the groups of the list of models below the favorites (`favorites.ts`), in the
// list's order, each with its heading. The order also fills the list's two columns to about one
// height.
// A model names its kind in its `site.ts`; nothing a model's script or the bake reads imports this.

/** The kinds, in the order the list shows them. */
export const KINDS = [
  { id: 'animals', title: 'Animals' },
  { id: 'birds', title: 'Birds' },
  { id: 'buildings', title: 'Buildings' },
  { id: 'boats', title: 'Boats' },
  { id: 'wear', title: 'To wear' },
  { id: 'use', title: 'To use' },
  { id: 'play', title: 'To play with' },
  { id: 'decorations', title: 'Decorations' },
  { id: 'figures', title: 'People and things' },
] as const;

export type Kind = (typeof KINDS)[number]['id'];
