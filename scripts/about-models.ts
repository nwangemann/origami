// The chooser's "About this model": every published model's `about.md`, read when a module asks for
// the list of models with `?about`, on the development server as in a build. A file that is not written as
// docs/authoring.md says, or that sends its reader into the repository, fails the build.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';
import { published } from '../src/models/index.ts';
import type { AboutPart, AboutRun } from '../src/ui/aboutData.ts';

const ASKED = 'src/models/index.ts?about';

/** Japanese writing, which the typeface sent does not hold: marked, so the right shapes are chosen. */
const JAPANESE = /([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+)/u;

/** One paragraph's runs: plain, a title or foreign word (`_so_`), or Japanese. */
function runsOf(text: string): AboutRun[] {
  const plain = text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/(^|[\s(_])"/g, '$1“')
    .replaceAll('"', '”')
    .replaceAll("'", '’');
  return plain.split(/_([^_]+)_/).flatMap((part, i): AboutRun[] => {
    if (i % 2 === 1) return [{ em: part }];
    return part
      .split(JAPANESE)
      .map((run, j): AboutRun => (j % 2 === 1 ? { ja: run } : run))
      .filter((run) => run !== '');
  });
}

/** One model's text: what it is, then each part under its heading. */
export function aboutOf(file: string): AboutPart[] {
  const text = readFileSync(file, 'utf8').trim();
  const wrong = /`|\]\([^)]*docs\/|https?:/.exec(text);
  if (wrong) throw new Error(`${file}: "${wrong[0]}" is not for a visitor (docs/authoring.md)`);
  const [title = '', ...rest] = text.split(/\n{2,}/);
  const parts: AboutPart[] = [{ heading: null, paragraphs: [] }];
  for (const block of rest) {
    if (block.startsWith('## ')) parts.push({ heading: block.slice(3).trim(), paragraphs: [] });
    else parts.at(-1)!.paragraphs.push(runsOf(block.replace(/\s+/g, ' ')));
  }
  if (!title.startsWith('# ') || parts.length < 2 || parts.some((p) => p.paragraphs.length === 0))
    throw new Error(`${file}: a title, what the model is, and "## Where it comes from" are needed`);
  return parts;
}

export function aboutModels(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'about-models',
    configResolved(resolved) {
      config = resolved;
    },
    load(id) {
      if (!id.endsWith(ASKED)) return null;
      const all = published.map(({ id: model }) => {
        const file = join(config.root, 'src/models', model, 'about.md');
        if (!existsSync(file)) throw new Error(`${model} is published without its about.md`);
        this.addWatchFile(file);
        return [model, aboutOf(file)] as const;
      });
      return `export default ${JSON.stringify(Object.fromEntries(all))};`;
    },
  };
}
