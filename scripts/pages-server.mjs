// node scripts/pages-server.mjs <folder> [--base=/origami/] [--port=n]
// A static server that answers as GitHub Pages does, to try a build where it will live.
// `<folder>` is the host's root: a site built for `/origami/` lies in `<folder>/origami`.
//  - No rewrite rule: an address that is no file gets the site's `404.html` with status 404.
//  - A page may be asked for without `.html`: `/fold/crane` is answered with `fold/crane.html`.
//  - A folder asked for without its last slash is redirected to the slash; with it, its
//    `index.html` is sent.
//  - Every file is sent with `Cache-Control: max-age=600`, hashed name or not, and text is gzipped.
//  - No other header can be set there, so none is sent here: no Content-Security-Policy.
// Without `--port` the system picks a free one; the address is printed. Also used as a module:
// `pagesServer(folder, { base, port })` resolves to the listening server.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};
/** What the host compresses. */
const TEXT = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt', '.webmanifest']);
const MAX_AGE = 'max-age=600';

const isFile = (path) => existsSync(path) && statSync(path).isFile();
const isFolder = (path) => existsSync(path) && statSync(path).isDirectory();

/** One file, as the host sends it. */
function send(req, res, status, file) {
  const kind = extname(file);
  const raw = readFileSync(file);
  const gzip = TEXT.has(kind) && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
  const body = gzip ? gzipSync(raw) : raw;
  res.writeHead(status, {
    'content-type': TYPES[kind] ?? 'application/octet-stream',
    'content-length': body.length,
    'cache-control': MAX_AGE,
    ...(gzip ? { 'content-encoding': 'gzip' } : {}),
    ...(TEXT.has(kind) ? { vary: 'Accept-Encoding' } : {}),
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

export function pagesServer(folder, { base = '/', port = 0 } = {}) {
  const root = resolve(folder);
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://host');
    let path;
    try {
      path = normalize(decodeURIComponent(url.pathname));
    } catch {
      path = '/\0';
    }
    const at = join(root, path);
    if (at.startsWith(root) && !path.includes('\0')) {
      if (isFile(at)) return send(req, res, 200, at);
      if (isFolder(at) && isFile(join(at, 'index.html'))) {
        if (path.endsWith('/')) return send(req, res, 200, join(at, 'index.html'));
        res.writeHead(301, { location: `${url.pathname}/${url.search}`, 'cache-control': MAX_AGE });
        return res.end();
      }
      if (!path.endsWith('/') && isFile(`${at}.html`)) return send(req, res, 200, `${at}.html`);
    }
    // Only a site's own addresses get its page; the rest of the host knows nothing of it.
    const notFound = join(root, base, '404.html');
    if (path.startsWith(base) && isFile(notFound)) return send(req, res, 404, notFound);
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    return res.end('Not found');
  });
  return new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => ok(server));
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = (name, fallback) =>
    args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
  const folder = args.find((a) => !a.startsWith('--'));
  const base = flag('base', '/');
  if (!folder || !/^\/([^/]+\/)*$/.test(base)) {
    console.error('usage: node scripts/pages-server.mjs <folder> [--base=/origami/] [--port=n]');
    process.exit(2);
  }
  const server = await pagesServer(folder, { base, port: Number(flag('port', '0')) });
  console.log(`http://127.0.0.1:${server.address().port}${base}`);
}
