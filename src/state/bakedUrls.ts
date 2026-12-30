// Where the baked files a page asks for are, from the site's root. The page fetches them, and a
// build asks for two of them ahead (scripts/preloads.ts): the browser joins the two only if the
// address is the same.
//
// In the repository the files keep their names from one release to the next. A build puts the start
// of each file's SHA-256 in its name (`crane.baked-1a2b3c4d.json`, scripts/baked-versions.ts), as it
// does for the script chunks. So a page never plays motions made for another release's script: a
// new page asks at an address the browser has never seen, and a tab left open since an earlier
// release asks for a file that is gone.

/** The start of each baked file's hash, by file name. Empty on the development server. */
export type BakedVersions = Readonly<Record<string, string>>;

/** A baked file's name in a build. */
export const builtName = (file: string, version: string): string =>
  file.replace(/\.json$/, `-${version}.json`);

/** What a model's baked files are called after its id. */
const SUFFIXES = {
  /** Its motions; a model whose folds are all plain has none. */
  motions: '.baked.json',
  /** What the paper's shading reads; every model has it. */
  openness: '.open.baked.json',
  /** What the cameras fit; every model has them. */
  framing: '.frame.baked.json',
  /** The finished paper, for a page that opens on it; every whole model has it. */
  finished: '.end.baked.json',
  /** The finished paper opened into its sheet; every whole model has it. */
  bloom: '.bloom.baked.json',
} as const;
export type BakedKind = keyof typeof SUFFIXES;

/** The address of a model's baked file, under the folder the site is served from. */
export function bakedUrl(
  base: string,
  kind: BakedKind,
  id: string,
  versions: BakedVersions = {},
): string {
  const file = id + SUFFIXES[kind];
  const name = Object.hasOwn(versions, file) ? builtName(file, versions[file]!) : file;
  return `${base}models/${encodeURIComponent(name)}`;
}
