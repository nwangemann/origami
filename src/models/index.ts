// The model catalog: each entry loads a model script and its meta lazily.
// This is the one place that says which models the site has: `published`. The rest are
// kept off the site: whole models it does not offer, and exercises for the engine. The scripts and the development pages
// read the whole `catalog`; a build holds the published models alone (scripts/public-check.ts
// fails it otherwise).
import type { ModelDefinition } from '../engine/dsl/index.ts';
import type { ModelMeta } from '../engine/types.ts';

/** A model's script and meta, as its folder exports them. */
export interface ModelSource {
  definition: ModelDefinition;
  meta: ModelMeta;
}

export interface CatalogEntry {
  id: string;
  /** Loads `<id>/model.ts` (default export) and `<id>/meta.ts` (default export). */
  load: () => Promise<ModelSource>;
}

/** The models the site offers. Their order in its list is not written here (`order.ts`). */
export const published: readonly CatalogEntry[] = [
  {
    id: 'dog',
    load: async () => ({
      definition: (await import('./dog/model.ts')).default,
      meta: (await import('./dog/meta.ts')).default,
    }),
  },
  {
    id: 'cup',
    load: async () => ({
      definition: (await import('./cup/model.ts')).default,
      meta: (await import('./cup/meta.ts')).default,
    }),
  },
  {
    id: 'paper-hat',
    load: async () => ({
      definition: (await import('./paper-hat/model.ts')).default,
      meta: (await import('./paper-hat/meta.ts')).default,
    }),
  },
  {
    id: 'cicada',
    load: async () => ({
      definition: (await import('./cicada/model.ts')).default,
      meta: (await import('./cicada/meta.ts')).default,
    }),
  },
  {
    id: 'helmet',
    load: async () => ({
      definition: (await import('./helmet/model.ts')).default,
      meta: (await import('./helmet/meta.ts')).default,
    }),
  },
  {
    id: 'swan',
    load: async () => ({
      definition: (await import('./swan/model.ts')).default,
      meta: (await import('./swan/meta.ts')).default,
    }),
  },
  {
    id: 'fortune-teller',
    load: async () => ({
      definition: (await import('./fortune-teller/model.ts')).default,
      meta: (await import('./fortune-teller/meta.ts')).default,
    }),
  },
  {
    id: 'crane',
    load: async () => ({
      definition: (await import('./crane/model.ts')).default,
      meta: (await import('./crane/meta.ts')).default,
    }),
  },
  {
    id: 'sailboat',
    load: async () => ({
      definition: (await import('./sailboat/model.ts')).default,
      meta: (await import('./sailboat/meta.ts')).default,
    }),
  },
  {
    id: 'crow',
    load: async () => ({
      definition: (await import('./crow/model.ts')).default,
      meta: (await import('./crow/meta.ts')).default,
    }),
  },
  {
    id: 'wallet',
    load: async () => ({
      definition: (await import('./wallet/model.ts')).default,
      meta: (await import('./wallet/meta.ts')).default,
    }),
  },
  {
    id: 'whale',
    load: async () => ({
      definition: (await import('./whale/model.ts')).default,
      meta: (await import('./whale/meta.ts')).default,
    }),
  },
  {
    id: 'house',
    load: async () => ({
      definition: (await import('./house/model.ts')).default,
      meta: (await import('./house/meta.ts')).default,
    }),
  },
  {
    id: 'piano',
    load: async () => ({
      definition: (await import('./piano/model.ts')).default,
      meta: (await import('./piano/meta.ts')).default,
    }),
  },
  {
    id: 'mecho',
    load: async () => ({
      definition: (await import('./mecho/model.ts')).default,
      meta: (await import('./mecho/meta.ts')).default,
    }),
  },
  {
    id: 'ocho',
    load: async () => ({
      definition: (await import('./ocho/model.ts')).default,
      meta: (await import('./ocho/meta.ts')).default,
    }),
  },
  {
    id: 'rowboat',
    load: async () => ({
      definition: (await import('./rowboat/model.ts')).default,
      meta: (await import('./rowboat/meta.ts')).default,
    }),
  },
  {
    id: 'kite',
    load: async () => ({
      definition: (await import('./kite/model.ts')).default,
      meta: (await import('./kite/meta.ts')).default,
    }),
  },
  {
    id: 'soldiers-cap',
    load: async () => ({
      definition: (await import('./soldiers-cap/model.ts')).default,
      meta: (await import('./soldiers-cap/meta.ts')).default,
    }),
  },
  {
    id: 'framed-cross',
    load: async () => ({
      definition: (await import('./framed-cross/model.ts')).default,
      meta: (await import('./framed-cross/meta.ts')).default,
    }),
  },
  {
    id: 'carp',
    load: async () => ({
      definition: (await import('./carp/model.ts')).default,
      meta: (await import('./carp/meta.ts')).default,
    }),
  },
  {
    id: 'picture-frame',
    load: async () => ({
      definition: (await import('./picture-frame/model.ts')).default,
      meta: (await import('./picture-frame/meta.ts')).default,
    }),
  },
  {
    id: 'photo-corners',
    load: async () => ({
      definition: (await import('./photo-corners/model.ts')).default,
      meta: (await import('./photo-corners/meta.ts')).default,
    }),
  },
  {
    id: 'forage-cap',
    load: async () => ({
      definition: (await import('./forage-cap/model.ts')).default,
      meta: (await import('./forage-cap/meta.ts')).default,
    }),
  },
  {
    id: 'paper-dart',
    load: async () => ({
      definition: (await import('./paper-dart/model.ts')).default,
      meta: (await import('./paper-dart/meta.ts')).default,
    }),
  },
  {
    id: 'fox-mask',
    load: async () => ({
      definition: (await import('./fox-mask/model.ts')).default,
      meta: (await import('./fox-mask/meta.ts')).default,
    }),
  },
  {
    id: 'fish',
    load: async () => ({
      definition: (await import('./fish/model.ts')).default,
      meta: (await import('./fish/meta.ts')).default,
    }),
  },
  {
    id: 'pinwheel',
    load: async () => ({
      definition: (await import('./pinwheel/model.ts')).default,
      meta: (await import('./pinwheel/meta.ts')).default,
    }),
  },
  {
    id: 'paper-boat',
    load: async () => ({
      definition: (await import('./paper-boat/model.ts')).default,
      meta: (await import('./paper-boat/meta.ts')).default,
    }),
  },
  {
    id: 'pajarita',
    load: async () => ({
      definition: (await import('./pajarita/model.ts')).default,
      meta: (await import('./pajarita/meta.ts')).default,
    }),
  },
  {
    id: 'shirt',
    load: async () => ({
      definition: (await import('./shirt/model.ts')).default,
      meta: (await import('./shirt/meta.ts')).default,
    }),
  },
  {
    id: 'yakko-san',
    load: async () => ({
      definition: (await import('./yakko-san/model.ts')).default,
      meta: (await import('./yakko-san/meta.ts')).default,
    }),
  },
  {
    id: 'tent',
    load: async () => ({
      definition: (await import('./tent/model.ts')).default,
      meta: (await import('./tent/meta.ts')).default,
    }),
  },
  {
    id: 'duck',
    load: async () => ({
      definition: (await import('./duck/model.ts')).default,
      meta: (await import('./duck/meta.ts')).default,
    }),
  },
  {
    id: 'lantern',
    load: async () => ({
      definition: (await import('./lantern/model.ts')).default,
      meta: (await import('./lantern/meta.ts')).default,
    }),
  },
  {
    id: 'pig',
    load: async () => ({
      definition: (await import('./pig/model.ts')).default,
      meta: (await import('./pig/meta.ts')).default,
    }),
  },
  {
    id: 'rabbit',
    load: async () => ({
      definition: (await import('./rabbit/model.ts')).default,
      meta: (await import('./rabbit/meta.ts')).default,
    }),
  },
  {
    id: 'japanese-house',
    load: async () => ({
      definition: (await import('./japanese-house/model.ts')).default,
      meta: (await import('./japanese-house/meta.ts')).default,
    }),
  },
  {
    id: 'butterfly',
    load: async () => ({
      definition: (await import('./butterfly/model.ts')).default,
      meta: (await import('./butterfly/meta.ts')).default,
    }),
  },
  {
    id: 'partridge',
    load: async () => ({
      definition: (await import('./partridge/model.ts')).default,
      meta: (await import('./partridge/meta.ts')).default,
    }),
  },
  {
    id: 'envelope',
    load: async () => ({
      definition: (await import('./envelope/model.ts')).default,
      meta: (await import('./envelope/meta.ts')).default,
    }),
  },
  {
    id: 'stairs',
    load: async () => ({
      definition: (await import('./stairs/model.ts')).default,
      meta: (await import('./stairs/meta.ts')).default,
    }),
  },
  {
    id: 'letter',
    load: async () => ({
      definition: (await import('./letter/model.ts')).default,
      meta: (await import('./letter/meta.ts')).default,
    }),
  },
  {
    id: 'boots',
    load: async () => ({
      definition: (await import('./boots/model.ts')).default,
      meta: (await import('./boots/meta.ts')).default,
    }),
  },
  {
    id: 'box',
    load: async () => ({
      definition: (await import('./box/model.ts')).default,
      meta: (await import('./box/meta.ts')).default,
    }),
  },
];

/**
 * Whole models the site does not offer, in the lab and the scripts and never in a build. They have
 * every baked file a published model has. The words written for one wait in its `site.held.ts`,
 * which the app does not read: it becomes `site.ts` when the model is published.
 */
const unlisted: readonly CatalogEntry[] = [
  {
    id: 'noshi-wrapper',
    load: async () => ({
      definition: (await import('./noshi-wrapper/model.ts')).default,
      meta: (await import('./noshi-wrapper/meta.ts')).default,
    }),
  },
  {
    id: 'purse',
    load: async () => ({
      definition: (await import('./purse/model.ts')).default,
      meta: (await import('./purse/meta.ts')).default,
    }),
  },
  {
    id: 'hammer',
    load: async () => ({
      definition: (await import('./hammer/model.ts')).default,
      meta: (await import('./hammer/meta.ts')).default,
    }),
  },
  {
    id: 'eagle',
    load: async () => ({
      definition: (await import('./eagle/model.ts')).default,
      meta: (await import('./eagle/meta.ts')).default,
    }),
  },
  {
    id: 'double-boat',
    load: async () => ({
      definition: (await import('./double-boat/model.ts')).default,
      meta: (await import('./double-boat/meta.ts')).default,
    }),
  },
  {
    id: 'lighthouse',
    load: async () => ({
      definition: (await import('./lighthouse/model.ts')).default,
      meta: (await import('./lighthouse/meta.ts')).default,
    }),
  },
  {
    id: 'cocked-hat',
    load: async () => ({
      definition: (await import('./cocked-hat/model.ts')).default,
      meta: (await import('./cocked-hat/meta.ts')).default,
    }),
  },
];

/** The bases and single folds the engine is checked on, off the site as well. */
const exercises: readonly CatalogEntry[] = [
  {
    id: 'prelim',
    load: async () => {
      const mod = await import('./_bases/prelim.ts');
      return { definition: mod.default, meta: mod.meta };
    },
  },
  {
    id: 'waterbomb',
    load: async () => {
      const mod = await import('./_bases/waterbomb.ts');
      return { definition: mod.default, meta: mod.meta };
    },
  },
  {
    id: 'reverse-inside',
    load: async () => {
      const mod = await import('./_bases/reverse-inside.ts');
      return { definition: mod.default, meta: mod.meta };
    },
  },
  {
    id: 'reverse-outside',
    load: async () => {
      const mod = await import('./_bases/reverse-outside.ts');
      return { definition: mod.default, meta: mod.meta };
    },
  },
  {
    id: 'reverse-body',
    load: async () => {
      const mod = await import('./_bases/reverse-body.ts');
      return { definition: mod.default, meta: mod.meta };
    },
  },
  {
    id: 'tuck',
    load: async () => {
      const mod = await import('./_bases/tuck.ts');
      return { definition: mod.default, meta: mod.meta };
    },
  },
  {
    id: 'brims',
    load: async () => {
      const mod = await import('./_bases/brims.ts');
      return { definition: mod.default, meta: mod.meta };
    },
  },
  {
    id: 'zigzag',
    load: async () => {
      const mod = await import('./_bases/zigzag.ts');
      return { definition: mod.default, meta: mod.meta };
    },
  },
  {
    id: 'tray',
    load: async () => {
      const mod = await import('./_bases/tray.ts');
      return { definition: mod.default, meta: mod.meta };
    },
  },
  {
    id: 'pulled-box',
    load: async () => {
      const mod = await import('./_bases/pulled-box.ts');
      return { definition: mod.default, meta: mod.meta };
    },
  },
];

/**
 * The models that are folded to a finished form, on the site or not: each has its finished paper
 * baked. Marked pure, as `catalog` is, so that a build, which reads `published` alone, drops
 * both lists and with them the other models' scripts.
 */
export const wholeModels: readonly CatalogEntry[] = /* @__PURE__ */ published.concat(unlisted);

/** Every model there is: the whole ones, then the exercises. */
export const catalog: readonly CatalogEntry[] = /* @__PURE__ */ published.concat(
  unlisted,
  exercises,
);
