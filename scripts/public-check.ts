// Part of every build: fails it when the built site holds anything that is not public. Public are
// the models listed as `published` in src/models/index.ts; the development lab, its styles
// and the exercises the engine is checked on are not. Modules are read from the bundler's output,
// styles and baked files from the built folder itself, `public/` included.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Plugin, ResolvedConfig } from 'vite';
import type { ModelDefinition } from '../src/engine/dsl/index.ts';
import { PREVIEWS, previewFile } from './page-words.ts';
import { SMALL_PICTURES } from '../src/pictures/sizes.ts';
import { CHOOSER_SHAPES, STILL_SHAPES, stillFile } from '../src/stills/shapes.ts';

/** The lab's code: its folder, and the paper's stopwatch, which only the lab reads. */
const LAB = /\/src\/(lab\/|scene\/paper\/poseStats\.ts)/;
const LAB_STYLES = 'src/lab/lab.css';
const PICTURES = 'src/pictures';
const STILLS = 'src/stills';
const STYLES = 'src/index.css';
const LAYOUT = 'src/design/pages.ts';
/** A baked file as a build names it (`builtName`, src/state/bakedUrls.ts): its model and its kind. */
const BAKED = /([^/\\]+?)(?:\.(open|frame|end|bloom))?\.baked-[0-9a-f]+\.json$/;
/** A file of the models' folder under another name: no page asks for it. */
const MODEL_FILE = /^models[/\\]/;

/** Every `max-aspect-ratio` a text asks for, width over height, each once, the narrowest first. */
const ratiosOf = (css: string): number[] =>
  [
    ...new Set(
      [...css.matchAll(/max-aspect-ratio:\s*([\d.]+)(?:\s*\/\s*([\d.]+))?/g)].map(
        ([, w, h]) => Number(w) / Number(h ?? 1),
      ),
    ),
  ].toSorted((a, b) => a - b);

const short = (id: string): string => id.replace(/^.*\/(?=src\/)/, '');
const classesOf = (css: string): Set<string> =>
  new Set(
    [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.([a-z][\w-]*)/gi)].map((m) => m[1]!),
  );

/**
 * The ids of the models a script defines, read from what it exports, so it does not matter how the
 * id is written. Null for a script that calls `defineModel` and exports no model.
 */
async function modelsOf(file: string): Promise<string[] | null> {
  const exported = Object.values((await import(pathToFileURL(file).href)) as object) as unknown[];
  const ids = exported.flatMap((v) => {
    const { id, script } = (v ?? {}) as Partial<ModelDefinition>;
    return typeof id === 'string' && typeof script === 'function' ? [id] : [];
  });
  return ids.length === 0 && /\bdefineModel\b/.test(readFileSync(file, 'utf8')) ? null : ids;
}

export function publicCheck(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'public-check',
    apply: 'build',
    configResolved(resolved) {
      config = resolved;
    },
    async writeBundle(options, bundle) {
      // Loaded here, not imported above: the development server would restart at every edit of it.
      const { published } = (await import(
        pathToFileURL(join(config.root, 'src/models/index.ts')).href
      )) as typeof import('../src/models/index.ts');
      const ids = new Set(published.map((e) => e.id));
      const problems: string[] = [];

      const built = new Set<string>();
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue;
        for (const [id, module] of Object.entries(chunk.modules)) {
          if (LAB.test(id) && (module.renderedLength > 0 || id.endsWith('.css'))) {
            problems.push(`${chunk.fileName} holds the lab's ${short(id)}`);
          }
          const file = id.replace(/\?.*$/, '');
          if (!/\/src\/models\/.*\.tsx?$/.test(file)) continue;
          const said = /\/src\/models\/([^/]+)\/site\.ts$/.exec(file)?.[1];
          if (said !== undefined && !ids.has(said))
            problems.push(`${chunk.fileName} holds ${short(id)}: ${said} is not published`);
          const models = await modelsOf(file);
          if (models === null) {
            problems.push(`${chunk.fileName} holds ${short(id)}, whose model cannot be read`);
          }
          for (const model of models ?? []) {
            built.add(model);
            if (!ids.has(model)) {
              problems.push(`${chunk.fileName} holds ${short(id)}: ${model} is not published`);
            }
          }
        }
      }

      const out = options.dir ?? join(config.root, config.build.outDir);
      const files = readdirSync(out, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => join(e.parentPath, e.name));
      const lab = classesOf(readFileSync(join(config.root, LAB_STYLES), 'utf8'));
      const shaded = new Set<string>();
      const framed = new Set<string>();
      const finished = new Set<string>();
      const blooms = new Set<string>();
      for (const file of files) {
        const name = file.slice(out.length + 1);
        const [, model, kind] = BAKED.exec(name) ?? [];
        if (model !== undefined) {
          if (!ids.has(model)) problems.push(`${name}: ${model} is not published`);
          if (kind === 'open') shaded.add(model);
          if (kind === 'frame') framed.add(model);
          if (kind === 'end') finished.add(model);
          if (kind === 'bloom') blooms.add(model);
        } else if (MODEL_FILE.test(name)) {
          problems.push(`${name} has no hash in its name (scripts/baked-versions.ts)`);
        }
        if (!/\.(css|html)$/.test(name)) continue;
        const text = readFileSync(file, 'utf8');
        const css = name.endsWith('.css')
          ? text
          : [...text.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
        const found = [...classesOf(css)].filter((c) => lab.has(c));
        if (found.length) problems.push(`${name} styles the lab: .${found.join(', .')}`);
      }
      // A published model the checks above cannot see would make them pass on nothing.
      for (const id of ids) {
        if (!built.has(id)) problems.push(`${id} is published, and its script is in no chunk`);
        if (!shaded.has(id) || !framed.has(id) || !finished.has(id) || !blooms.has(id))
          problems.push(`${id} is published without its baked files`);
      }
      // The menu shows a picture of every model it names, in each size (scripts/model-pictures.mjs).
      for (const folder of [PICTURES, ...SMALL_PICTURES.map((side) => `${PICTURES}/${side}`)]) {
        const held = join(config.root, folder);
        const pictures = new Set(existsSync(held) ? readdirSync(held) : []);
        for (const id of ids) {
          if (!pictures.has(`${id}.webp`))
            problems.push(`${folder}/${id}.webp is missing: npm run shots -- --set=models`);
        }
        for (const file of pictures) {
          const model = /^(.+)\.webp$/.exec(file)?.[1];
          if (model !== undefined && !ids.has(model))
            problems.push(`${folder}/${file}: ${model} is not published`);
        }
      }
      // A link to a model shows a picture of it (scripts/page-head.ts).
      const previews = new Set([...ids].map(previewFile));
      for (const file of previews) {
        if (!existsSync(join(out, file)))
          problems.push(`${file} is missing: npm run shots -- --set=preview`);
      }
      for (const file of files) {
        const name = relative(out, file).split(sep).join('/');
        if (name.startsWith(`${PREVIEWS}/`) && !previews.has(name))
          problems.push(`public/${name} is of no published model`);
      }
      // The chooser's ground is a still of the model asked for, with the model's box in it.
      const boxes = JSON.parse(
        readFileSync(join(config.root, STILLS, 'choose.json'), 'utf8'),
      ) as Record<string, unknown>;
      const chooser = new Set(
        [...ids].flatMap((id) =>
          CHOOSER_SHAPES.flatMap((s) => [`${id}-${s}-new`, `${id}-${s}-known`]),
        ),
      );
      for (const name of chooser) {
        if (!existsSync(join(config.root, STILLS, `choose-${name}.webp`)) || !boxes[name])
          problems.push(`the chooser has no still ${name}: npm run shots -- --set=stills`);
      }
      for (const file of readdirSync(join(config.root, STILLS))) {
        const name = /^choose-(.+)\.webp$/.exec(file)?.[1];
        if (name !== undefined && !chooser.has(name))
          problems.push(`${STILLS}/${file} is of no published model`);
      }
      // A model's page opens on a still of its unfolded sheet; the page's own script names them all,
      // so scripts/page-shell.ts stops a build that lacks one.
      const opening = new Set(
        [...ids].flatMap((id) => STILL_SHAPES.map(([s]) => stillFile(id, s))),
      );
      for (const file of readdirSync(join(config.root, STILLS))) {
        if (/^fold-.+\.webp$/.test(file) && !opening.has(file))
          problems.push(`${STILLS}/${file} is of no published model`);
      }
      // The first page's ground is a still the style sheet names (scripts/stills.mjs): the bundler
      // only warns about one that is not there.
      const sheet = readFileSync(join(config.root, STYLES), 'utf8');
      for (const [, name] of sheet.matchAll(/url\('\.\/stills\/([\w-]+\.webp)\?no-inline'\)/g)) {
        if (!existsSync(join(config.root, STILLS, name!)))
          problems.push(`${STILLS}/${name} is missing: npm run shots -- --set=stills`);
      }
      // Where the first page turns upright is written in four places that cannot read each other:
      // the style sheet's queries, the stills' shapes, the camera's end view and the word in the sand.
      const { LANDING, MARK } = (await import(
        pathToFileURL(join(config.root, LAYOUT)).href
      )) as typeof import('../src/design/pages.ts');
      const shapes = ratiosOf(STILL_SHAPES.map(([, query]) => query).join('\n'));
      const asked = ratiosOf(sheet);
      if (asked.join() !== shapes.join())
        problems.push(
          `${STYLES} asks for the aspect ratios ${asked.join(', ')} and ` +
            `src/stills/shapes.ts for ${shapes.join(', ')}: they are the same shapes`,
        );
      const [upright = NaN] = ratiosOf(STILL_SHAPES.find(([shape]) => shape === 'upright')![1]);
      for (const [name, value] of [
        ['LANDING.tallFullAspect', LANDING.tallFullAspect],
        ['MARK.sandAbove', MARK.sandAbove],
      ] as const) {
        if (value !== upright)
          problems.push(
            `${name} (${LAYOUT}) is ${value} and the upright shape of src/stills/shapes.ts ${upright}`,
          );
      }
      if (problems.length) this.error(`public-check:\n  ${problems.join('\n  ')}`);
    },
  };
}
