// Part of every build: reads from the bundler's output which packages have code or a file in the
// built site, and for each its version, license, copyright line and license text from the
// installed package's own files. The build fails when that list is not, to the letter, the
// packages section of THIRD_PARTY_NOTICES.md, when a license is not on the permissive list below,
// or when bundled code carries a notice of its own that the section does not account for. The same
// text goes into the site as a plain file beside the page. `npm run notices` writes the section.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin, ResolvedConfig } from 'vite';
import { NOTICES_FILE } from '../src/siteName.ts';

/** The notices, and the heading its written part starts at (it runs to the end of the file). */
const FILE = 'THIRD_PARTY_NOTICES.md';
const HEADING = '## Packages in the built site';
/** The copy the site carries. */
export const SITE_FILE = NOTICES_FILE;

/** Licenses that ask for no more than their notice. Any other name stops the build. */
const PERMISSIVE = new Set([
  '0BSD',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'CC0-1.0',
  'ISC',
  'MIT',
  'OFL-1.1',
  'Unlicense',
]);
/** Modules the bundler adds itself, by the start of their name, and the package they are from. */
const HELPERS: readonly (readonly [string, string])[] = [
  ['\0vite/', 'vite'],
  ['\0rolldown/', 'rolldown'],
];
/** A license file that also lists what the package bundles: its own part ends at this line. */
const OWN_PART_ENDS: Record<string, string> = { vite: '# Licenses of bundled dependencies' };
/**
 * Code a package carries inside its own files under another holder's notice: the holder as the
 * notice names it, what the code is, and the listed package whose license text is the same.
 */
const CARRIED: Record<string, { holder: string; what: string; license: string; textOf: string }> = {
  '@react-three/fiber': {
    holder: 'Copyright (c) Meta Platforms, Inc. and affiliates.',
    what: 'react-reconciler',
    license: 'MIT',
    textOf: 'react',
  },
};

/**
 * A package that ships no license file though its repository has one: the copyright line there, and
 * a package here whose file holds the same license's standard text.
 */
const FROM_REPOSITORY: Record<string, { copyright: string; textOf: string }> = {
  '@react-three/fiber': { copyright: 'Copyright (c) 2019-2025 Poimandres', textOf: 'zustand' },
};

interface Entry {
  name: string;
  version: string;
  license: string;
  /** The first copyright line of the license file, or null when the package ships none. */
  copyright: string | null;
  author: string | null;
  /** The license file's name and text, or null. */
  file: string | null;
  text: string | null;
  wholeFile: boolean;
}

const tidy = (text: string): string =>
  text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();
/** A copyright line as compared: letters and digits only, so "©" and "(c)" read alike. */
const plain = (line: string): string =>
  line
    .toLowerCase()
    .replace(/\(c\)|©/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function authorOf(author: unknown): string | null {
  // The name alone: an email address or a link in a manifest is not repeated here.
  if (typeof author === 'string') return author.replace(/\s*[<(].*$/, '');
  if (author && typeof author === 'object' && 'name' in author) return String(author.name);
  return null;
}

/** From a package's folder up to `node_modules`. */
const relativeRoot = (name: string): string => (name.startsWith('@') ? '../..' : '..');

function readEntry(dir: string): Entry {
  const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
    name: string;
    version: string;
    license?: unknown;
    author?: unknown;
  };
  const file = readdirSync(dir).find((f) => /^(licen[sc]e|unlicense|copying)(\.|-|$)/i.test(f));
  let text = file ? tidy(readFileSync(join(dir, file), 'utf8')) : null;
  const end = OWN_PART_ENDS[manifest.name];
  const cut = text !== null && end !== undefined ? text.indexOf(end) : -1;
  if (text !== null && cut >= 0) text = text.slice(0, cut).trim();
  const upstream = text === null ? FROM_REPOSITORY[manifest.name] : undefined;
  if (upstream) {
    const like = tidy(
      readFileSync(join(dir, relativeRoot(manifest.name), upstream.textOf, 'LICENSE'), 'utf8'),
    );
    if (!/^[ \t]*copyright\b.*$/im.test(like))
      throw new Error(`No copyright line to replace in ${upstream.textOf}'s license.`);
    text = like.replace(/^[ \t]*copyright\b.*$/im, upstream.copyright);
  }
  return {
    name: manifest.name,
    version: manifest.version,
    license: typeof manifest.license === 'string' ? manifest.license : '',
    copyright: text?.split('\n').find((line) => /^\s*copyright\b/i.test(line)) ?? null,
    author: authorOf(manifest.author),
    file: file ?? null,
    text,
    wholeFile: cut < 0,
  };
}

/** What a package's line says besides its name: license, holder, and where the text is from. */
function lineOf(e: Entry): string {
  const carried = CARRIED[e.name];
  const more = carried
    ? ` It carries ${carried.what} (${carried.license}, ${carried.holder.replace(/\.$/, '')}), ` +
      `whose license text is the one printed for ${carried.textOf}.`
    : '';
  if (e.text === null) {
    const by = e.author ? ` and ${e.author} as its author` : ' and no author';
    return `${e.license}. The package ships no license file; its manifest names this license${by}.${more}`;
  }
  if (e.file === null) {
    return `${e.license}. ${e.copyright?.trim() ?? 'No copyright line'}. The package ships no license file; the line is from its repository's.${more}`;
  }
  const line = e.copyright?.trim().replace(/\.$/, '') ?? 'No copyright line';
  const part = e.wholeFile ? '' : ', the part for its own code';
  return `${e.license}. ${line}. License text from the package's ${e.file}${part}.${more}`;
}

function markdown(entries: Entry[]): string {
  const parts = [
    HEADING,
    `Written by \`npm run notices\` from the build itself; a build fails when this section and the built files disagree. The site carries the same text as \`${SITE_FILE}\`.`,
  ];
  for (const e of entries) {
    parts.push(`### ${e.name} ${e.version}`, '```text\n' + lineOf(e) + '\n```');
    if (e.text !== null) parts.push('```text\n' + e.text + '\n```');
  }
  return parts.join('\n\n') + '\n';
}

function plainText(entries: Entry[]): string {
  const rule = '-'.repeat(72);
  const parts = [
    'Third-party notices\n\nThe packages whose code or files are in this site, each with its license.',
  ];
  for (const e of entries) {
    parts.push(`${rule}\n${e.name} ${e.version}\n${lineOf(e)}` + (e.text ? `\n\n${e.text}` : ''));
  }
  return parts.join('\n\n') + '\n';
}

export function notices(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'notices',
    apply: 'build',
    configResolved(resolved) {
      config = resolved;
    },
    generateBundle(_, bundle) {
      const modules = join(config.root, 'node_modules');
      const problems: string[] = [];
      /** Package folders by name, and the files of each that left code in a chunk. */
      const dirs = new Map<string, string>();
      const kept = new Map<string, string[]>();
      const add = (path: string): string | null => {
        const m = /^(.*\/node_modules\/)((?:@[^/]+\/)?[^/]+)\//.exec(path);
        if (!m) return null;
        dirs.set(m[2]!, m[1]! + m[2]!);
        return m[2]!;
      };
      for (const item of Object.values(bundle)) {
        if (item.type === 'asset') {
          for (const from of item.originalFileNames) add(join(config.root, from));
          continue;
        }
        for (const [id, module] of Object.entries(item.modules)) {
          const file = id.replace(/\?.*$/, '');
          if (module.renderedLength === 0 && !file.endsWith('.css')) continue;
          const helper = HELPERS.find(([start]) => id.startsWith(start));
          if (helper) {
            dirs.set(helper[1], join(modules, helper[1]));
          } else if (id.startsWith('\0')) {
            problems.push(`${JSON.stringify(id)} is in ${item.fileName}: whose code is it?`);
          } else {
            const name = add(file);
            if (name !== null) kept.set(name, [...(kept.get(name) ?? []), file]);
            // The notices themselves are the credits page's words (scripts/credits.ts).
            else if (file === join(config.root, FILE)) continue;
            else if (existsSync(file) && /@license|\bcopyright\b/i.test(readFileSync(file, 'utf8')))
              problems.push(`${file} carries a notice of its own: give it a line in ${FILE}`);
          }
        }
      }

      const entries = [...dirs.values()]
        .map(readEntry)
        .toSorted((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      const names = new Set(entries.map((e) => e.name));
      for (const e of entries) {
        if (!PERMISSIVE.has(e.license))
          problems.push(
            `${e.name} ${e.version} is under "${e.license}", not a known permissive license`,
          );
        if (e.text?.includes('```'))
          problems.push(`${e.name}: its license text holds a code fence`);
        // A notice inside the bundled code that the package's own license text does not cover.
        const own = plain(e.text ?? '');
        const carried = CARRIED[e.name];
        const found = new Set<string>();
        for (const file of kept.get(e.name) ?? []) {
          const code = readFileSync(file, 'utf8');
          for (let at = code.indexOf('@license'); at >= 0; at = code.indexOf('@license', at + 1)) {
            const end = code.indexOf('*/', at);
            for (const line of code.slice(at, end < 0 ? undefined : end).split('\n')) {
              const holder = line.replace(/^[\s*]+/, '').trim();
              if (/^copyright\b/i.test(holder) && !own.includes(plain(holder))) found.add(holder);
            }
          }
        }
        for (const holder of found) {
          if (holder !== carried?.holder)
            problems.push(
              `${e.name} carries code under "${holder}": name it in scripts/notices.ts`,
            );
        }
        if (carried && !found.has(carried.holder))
          problems.push(
            `${e.name} no longer carries ${carried.what}: drop it from scripts/notices.ts`,
          );
        if (carried && !names.has(carried.textOf))
          problems.push(`${e.name} points at the text of ${carried.textOf}, which is not listed`);
      }
      for (const name of Object.keys(CARRIED)) {
        if (!names.has(name)) problems.push(`${name} is not in the build: drop it from CARRIED`);
      }

      const file = join(config.root, FILE);
      const now = readFileSync(file, 'utf8');
      const at = now.indexOf(HEADING);
      const section = markdown(entries);
      if (process.env.NOTICES === 'write' && problems.length === 0) {
        writeFileSync(file, (at < 0 ? now.trimEnd() + '\n\n' : now.slice(0, at)) + section);
        console.log(`${FILE}: ${entries.length} packages`);
      } else if (at < 0 || now.slice(at) !== section) {
        const listed = new Set([...now.matchAll(/^### (\S+ \S+)$/gm)].map((m) => m[1]!));
        const built = new Set(entries.map((e) => `${e.name} ${e.version}`));
        const gained = [...built].filter((n) => !listed.has(n));
        const gone = [...listed].filter((n) => !built.has(n));
        problems.push(
          `${FILE} is not what the build holds` +
            (gained.length ? `; not named there: ${gained.join(', ')}` : '') +
            (gone.length ? `; named there, not in the build: ${gone.join(', ')}` : '') +
            (gained.length + gone.length ? '' : '; a license, a holder or a text differs') +
            '. Read what changed, then run `npm run notices`',
        );
      }
      if (problems.length) this.error(`notices:\n  ${problems.join('\n  ')}`);
      this.emitFile({ type: 'asset', fileName: SITE_FILE, source: plainText(entries) });
    },
  };
}

// The build loads this file again through the config, where it also looks like the script that
// was started: the variable tells that copy apart.
if (process.argv[1] === fileURLToPath(import.meta.url) && process.env.NOTICES !== 'write') {
  process.env.NOTICES = 'write';
  const { build } = await import('vite');
  await build({ logLevel: 'warn', build: { write: false } });
}
