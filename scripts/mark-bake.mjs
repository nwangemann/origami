// npm run mark:bake : writes the name's two pictures into src/design/marks/ from the font
// package (Shippori Mincho, with its Japanese glyphs, which the site itself does not send).
//   kanji.png      the distance to the word's outline in the bold weight, for the sand: 0.5 at
//                  the outline, brighter outside, `MARK.rangeEm` of an em to each end of the scale
//   kanji-ink.png  the word in the regular weight as ink (alpha), for an upright phone's scroll
// The sizes it prints belong in `MARK` (src/design/pages.ts).
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { crc32, deflateSync } from 'node:zlib';
import { chromium } from '@playwright/test';
import { MARK } from '../src/design/pages.ts';

const WORD = '折り紙';
const OUT = 'src/design/marks';
const FONT = 'node_modules/@fontsource/shippori-mincho';
/** The word is drawn this many times larger than it is kept, and halved down. */
const OVER = 4;
/** The ink picture's texels to an em, and the share of an em from glyph to glyph. */
const INK_EM = 128;
const ADVANCE = 1.04;

// The font's files, served to the page: a page on about:blank may not read them from disk.
const server = createServer((req, res) => {
  try {
    const file = readFileSync(FONT + decodeURIComponent(new URL(req.url, 'http://x').pathname));
    res.writeHead(200, {
      'content-type': req.url.endsWith('.css') ? 'text/css' : 'font/woff2',
      'access-control-allow-origin': '*',
    });
    res.end(file);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}`;

// The cached browser: the installed Playwright may expect a newer build than the cache holds.
const cache = `${homedir()}/Library/Caches/ms-playwright/`;
const shell = readdirSync(cache)
  .filter((d) => d.startsWith('chromium_headless_shell-'))
  .toSorted((a, b) => b.split('-')[1] - a.split('-')[1])[0];
const browser = await chromium.launch({
  executablePath: `${cache}${shell}/chrome-headless-shell-mac-arm64/chrome-headless-shell`,
});
const page = await browser.newPage();
await page.goto(`${base}/japanese-400.css`);

/** Draws the word in a column and returns it as a PNG: its distance picture, or its ink. */
const draw = (job) =>
  page.evaluate(async ({ word, weight, em, over, range, advance, from }) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = `${from}/japanese-${weight}.css`;
    document.head.append(link);
    await new Promise((done) => {
      link.addEventListener('load', done);
      link.addEventListener('error', done);
    });
    const big = em * over;
    const font = `${weight} ${big}px "Shippori Mincho"`;
    await document.fonts.load(font, word);
    if (!document.fonts.check(font, word)) throw new Error('the font did not load');
    const chars = [...word];
    const pad = Math.round(big * range);
    const w = big + 2 * pad;
    const h = Math.ceil(big * advance * chars.length) + 2 * pad;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d');
    g.font = font;
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.fillStyle = range > 0 ? '#000' : 'transparent';
    g.fillRect(0, 0, w, h);
    g.fillStyle = range > 0 ? '#fff' : '#000';
    chars.forEach((c, i) => g.fillText(c, w / 2, pad + big * advance * (i + 0.5)));
    if (range > 0) {
      // The exact distance to the ink and to the ground (Felzenszwalb and Huttenlocher).
      const px = g.getImageData(0, 0, w, h).data;
      const FAR = 1e20;
      const line = (f, n, d, v, z) => {
        let k = 0;
        v[0] = 0;
        z[0] = -FAR;
        z[1] = FAR;
        for (let q = 1; q < n; q++) {
          let s;
          do {
            const r = v[k];
            s = (f[q] + q * q - f[r] - r * r) / (2 * q - 2 * r);
          } while (s <= z[k] && --k > -1);
          k++;
          v[k] = q;
          z[k] = s;
          z[k + 1] = FAR;
        }
        k = 0;
        for (let q = 0; q < n; q++) {
          while (z[k + 1] < q) k++;
          const r = v[k];
          d[q] = (q - r) * (q - r) + f[r];
        }
      };
      const distance = (grid) => {
        const n = Math.max(w, h);
        const f = new Float64Array(n);
        const d = new Float64Array(n);
        const v = new Int32Array(n);
        const z = new Float64Array(n + 1);
        for (let x = 0; x < w; x++) {
          for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
          line(f, h, d, v, z);
          for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
        }
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) f[x] = grid[y * w + x];
          line(f, w, d, v, z);
          for (let x = 0; x < w; x++) grid[y * w + x] = Math.sqrt(d[x]);
        }
      };
      const outside = new Float64Array(w * h);
      const inside = new Float64Array(w * h);
      for (let i = 0; i < w * h; i++) {
        const ink = px[i * 4] >= 128;
        outside[i] = ink ? 0 : FAR;
        inside[i] = ink ? FAR : 0;
      }
      distance(outside);
      distance(inside);
      const img = g.createImageData(w, h);
      for (let i = 0; i < w * h; i++) {
        const d = outside[i] > 0 ? outside[i] - 0.5 : 0.5 - inside[i];
        const v = Math.max(0, Math.min(255, Math.round(127.5 + (d / pad) * 127.5)));
        img.data.set([v, v, v, 255], i * 4);
      }
      g.putImageData(img, 0, 0);
    }
    // Halved down in steps, which also smooths the one-texel steps of the outline.
    let kept = canvas;
    for (let k = over; k > 1; k /= 2) {
      const half = document.createElement('canvas');
      half.width = Math.round(kept.width / 2);
      half.height = Math.round(kept.height / 2);
      const hg = half.getContext('2d');
      hg.imageSmoothingQuality = 'high';
      hg.drawImage(kept, 0, 0, half.width, half.height);
      kept = half;
    }
    const { width, height } = kept;
    const at = range > 0 ? 0 : 3;
    const texels = kept.getContext('2d').getImageData(0, 0, width, height).data;
    return {
      width,
      height,
      values: Array.from({ length: width * height }, (_, i) => texels[i * 4 + at]),
    };
  }, job);

/** One chunk of a PNG. */
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};

/** PNG's fourth guess at a texel: whichever neighbor lies nearest a + b - c. */
const paeth = (a, b, c) => {
  const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** A PNG of one byte a texel: gray, or with `alpha` black ink of that opacity. */
const png = ({ width, height, values }, alpha) => {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  // Eight bits: a gray, or for ink a palette of blacks from clear to full.
  head.set([8, alpha ? 3 : 0, 0, 0, 0], 8);
  const at = (x, y) => (x < 0 || y < 0 ? 0 : values[y * width + x]);
  const guesses = [
    () => 0,
    (x, y) => at(x - 1, y),
    (x, y) => at(x, y - 1),
    (x, y) => (at(x - 1, y) + at(x, y - 1)) >> 1,
    (x, y) => paeth(at(x - 1, y), at(x, y - 1), at(x - 1, y - 1)),
  ];
  const pack = (filterOf) =>
    deflateSync(
      Buffer.concat(
        Array.from({ length: height }, (_row, y) => {
          const f = filterOf(y);
          const line = Array.from({ length: width }, (_, x) => at(x, y) - guesses[f](x, y));
          return Buffer.from([f, ...line.map((v) => v & 255)]);
        }),
      ),
      { level: 9, memLevel: 9 },
    );
  // One filter for the whole picture, whichever packs it smallest.
  const data = guesses.map((_guess, f) => pack(() => f)).toSorted((a, b) => a.length - b.length)[0];
  const blacks = Buffer.from(Array.from({ length: 256 }, (_, i) => i));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    ...(alpha ? [chunk('PLTE', Buffer.alloc(768)), chunk('tRNS', blacks)] : []),
    chunk('IDAT', data),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

const save = (name, made, alpha = false) => {
  const file = png(made, alpha);
  writeFileSync(`${OUT}/${name}`, file);
  console.log(`${name}: ${made.width} x ${made.height}, ${file.length} bytes`);
};
save(
  'kanji.png',
  await draw({
    word: WORD,
    weight: 700,
    em: MARK.emPx,
    over: OVER,
    range: MARK.rangeEm,
    advance: ADVANCE,
    from: base,
  }),
);
save(
  'kanji-ink.png',
  await draw({
    word: WORD,
    weight: 400,
    em: INK_EM,
    over: 2,
    range: 0,
    advance: ADVANCE,
    from: base,
  }),
  true,
);
await browser.close();
server.close();
