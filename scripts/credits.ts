// The credits page's data: THIRD_PARTY_NOTICES.md and LICENSE, read when a module asks for the
// notices with `?credits`, on the development server as in a build. Nothing is kept twice: the
// hand-written sections and the packages' lines and license texts are the file's own, and a build
// fails when that file is not what the built site holds (scripts/notices.ts).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';
import type { CreditsBlock, CreditsData } from '../src/ui/creditsData.ts';

const FILE = 'THIRD_PARTY_NOTICES.md';
const OWN = 'LICENSE';
const QUERY = '?credits';
const PACKAGES = '## Packages in the built site';
/** A line this long was cut by its width, not by its meaning: the next one goes on in it. */
const WRAPPED_FROM = 55;

/** Markdown's marks taken off a line of prose: a link keeps its words, code its name. */
const prose = (text: string): string =>
  text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * A license text set for a page: lines that were cut at a column are joined again, so the text
 * wraps to the screen it is read on. Short lines, lists, rules and indented lines keep their
 * breaks; no word is added or lost.
 */
export function unwrap(text: string): string {
  const lines = text.split('\n');
  let out = '';
  lines.forEach((line, i) => {
    const next = lines[i + 1];
    const goesOn =
      next !== undefined &&
      line.length >= WRAPPED_FROM &&
      /^[^\s\-*#(\d]/.test(next) &&
      !/^copyright\b/i.test(next);
    out += line + (next === undefined ? '' : goesOn ? ' ' : '\n');
  });
  return out;
}

function sectionsOf(text: string): CreditsData['sections'] {
  return text
    .split(/^## /m)
    .slice(1)
    .map((part) => {
      const [heading = '', ...rest] = part.split('\n');
      const blocks: CreditsBlock[] = [];
      for (const chunk of rest.join('\n').split(/\n{2,}/)) {
        const lines = chunk.split('\n').filter((l) => l.trim());
        if (lines.length === 0) continue;
        if (lines.every((l) => l.startsWith('- '))) {
          blocks.push({ items: lines.map((l) => prose(l.slice(2))) });
        } else blocks.push({ p: prose(lines.join(' ')) });
      }
      return { heading: heading.trim(), blocks };
    });
}

function packagesOf(text: string): CreditsData['packages'] {
  return text
    .split(/^### /m)
    .slice(1)
    .map((part) => {
      const [title = ''] = part.split('\n');
      const at = title.lastIndexOf(' ');
      const fenced = [...part.matchAll(/^```text\n([\s\S]*?)\n```$/gm)].map((m) => m[1]!);
      const line = fenced[0];
      if (at < 0 || line === undefined) throw new Error(`credits: cannot read "${title}"`);
      return {
        name: title.slice(0, at),
        version: title.slice(at + 1),
        // The license's short name ends at the first full stop that ends a sentence ("OFL-1.1.").
        license: line.slice(0, line.indexOf('. ')),
        line,
        text: fenced[1] === undefined ? null : unwrap(fenced[1]),
      };
    });
}

export function creditsData(root: string): CreditsData {
  const notices = readFileSync(join(root, FILE), 'utf8');
  const at = notices.indexOf(PACKAGES);
  if (at < 0) throw new Error(`credits: ${FILE} has no "${PACKAGES}"`);
  const own = readFileSync(join(root, OWN), 'utf8').trim();
  const holder = own.split('\n').find((l) => /^\s*copyright\b/i.test(l));
  const packages = packagesOf(notices.slice(at));
  if (!holder || packages.length === 0) throw new Error('credits: no holder or no packages');
  if (packages.some((p) => !/^[\w.-]+$/.test(p.license)))
    throw new Error('credits: a package line does not start with its license');
  return {
    own: {
      holder: holder.trim(),
      license: String(
        (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { license?: unknown })
          .license ?? '',
      ),
      text: unwrap(own),
    },
    sections: sectionsOf(notices.slice(0, at)),
    packages,
  };
}

export function credits(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'credits',
    configResolved(resolved) {
      config = resolved;
    },
    load(id) {
      if (!id.endsWith(FILE + QUERY)) return null;
      this.addWatchFile(join(config.root, FILE));
      this.addWatchFile(join(config.root, OWN));
      return `export default ${JSON.stringify(creditsData(config.root))};`;
    },
  };
}
