// The shape of a model's `site.ts`: what the site says and shows of it besides its paper. Every
// published model has one, and a build stops without it (scripts/page-words.ts). The app reads them
// through src/modelSites.ts.
//
// The bake runs none of this, and an edit to a `site.ts` must not make it stale: nothing that a
// `model.ts`, a `meta.ts` or the engine imports may import one.
import type { PATTERN } from '../design/pages.ts';
import type { ModelMeta } from '../engine/types.ts';
import type { Kind } from './kinds.ts';

/** Where a model's petal lies: x and z, meters, the way its tip points, degrees, and its size. */
export type PetalPlace = readonly [x: number, z: number, yawDeg: number, scale?: number];

/**
 * A card lying in a finished model's four pockets, meters: half its width and half its depth, its
 * height over the stone, between the layers that hold it, and where a pocket's slanting mouth lies,
 * as the sum of the distances from the model's middle along the two sides.
 */
export interface CardPlace {
  half: readonly [x: number, z: number];
  height: number;
  mouth: number;
}

/** A printed pattern's strength while the paper folds, and once it is folded. */
export type PrintInk = readonly [folding: number, folded: number];

/**
 * The model to fold after this one, named on its finished card: one that grows from it, or the next
 * of its kind.
 */
export interface NextModel {
  /** A published model's id. */
  to: string;
  /**
   * Where this model, finished and lying flat, is the same folded sheet as `to`: after that step of
   * `to`. The way opens there, so the paper in the hand goes on (`npm run validate:models` holds the
   * two to be the same).
   */
  step?: number;
  /** Why this one: what it shares or what it adds, 22 words at most. */
  why: string;
}

/** A model's `site.ts`, its default export. What a model does without is written out: 'none'. */
export interface ModelSite {
  meta: ModelMeta;
  /** What it is: its group in the list of models (`KINDS` in src/models/kinds.ts). */
  kind: Kind;
  /** The page's title, without the site's name. */
  pageTitle: string;
  /**
   * Its name inside a sentence, after "your" or "the", where the title in lower case would be wrong:
   * a proper name.
   */
  inSentence?: string;
  /** The name is a plural, and the verb beside it is too. */
  plural?: true;
  /** The chooser's line on what it is; the paper it takes is added after it. */
  line: string;
  /** What to do with the real one in the hand: the finished card's lines, 22 words each at most. */
  finish: readonly string[] | 'none';
  /** What to fold next; `'none'` where a path ends. */
  next: NextModel | 'none';
  /** Where the petal that stays comes to lie (`PETAL_REST` in src/design/pages.ts). */
  petal: PetalPlace | 'none';
  /** A model made to hold a card: where its finish shows one, which can be taken out again. */
  card?: CardPlace;
  /** The printed papers it is offered in (`PATTERN` in src/design/pages.ts). */
  prints: Readonly<Record<keyof typeof PATTERN.shapes, PrintInk | 'none'>>;
}

/** The same file's `head`: what the build alone reads, and the app does not carry. */
export interface SiteHead {
  /** What a search result says under the page's title. */
  description: string;
  /** What the picture shows that a link to the page brings with it. */
  picture: string;
}
