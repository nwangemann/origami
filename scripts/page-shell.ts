// Part of every build: `index.html` as it is sent holds all a page needs to show its first words.
//  - The stylesheet, whole (about 4 KB compressed), and the design tokens it reads. Both are the
//    build's own output, so they cannot drift from the app's, and no route has an unstyled moment.
//  - A preload for the one font file.
//  - The words each page always opens with: the landing's title, the tutorial's link back to the
//    garden, the credits page's way back and title, rendered here from the app's own components (src/ui/firstWords.tsx). A line of script
//    picks them by the address before the first paint; an address that shows neither gets none. The
//    app then puts its own in the same place.
//  - What to say when the entry script never arrives or cannot run, shown by the same line of
//    script, and a `<noscript>` line (in index.html itself) for a browser that runs none.
//  - The same line of script then asks for the page's model (scripts/preloads.ts). It comes after
//    the words, so they wait for none of it.
//  - An empty picture nobody sees, for Safari. Until a page has finished loading, WebKit holds its
//    first paint back while what is laid out is 200 characters of text or fewer and no picture
//    larger than 32 by 32 pixels, and a font is still on its way: the first words are a title and
//    a line, so the page stayed white until the entry script had come. A laid-out `<svg>` over
//    that size counts as a picture, and the words are painted as soon as they are parsed.
// The build ends by printing what a Content-Security-Policy must allow for them (docs/development.md).
// The development server does without: there the app sets the tokens and Vite the styles.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport, type Plugin, type ResolvedConfig } from 'vite';
import { ROUTES } from '../src/routes.ts';
import { PROGRESS_KEY, latestOf } from '../src/state/progress.ts';
import { SITE_NAME } from '../src/siteName.ts';
import {
  STEP_COUNTS_ID,
  STILL_SHAPES,
  STILL_PROPERTY,
  openingKind,
  stillFile,
} from '../src/stills/shapes.ts';
import { FAILED_MARK } from '../src/ui/failedMark.ts';
import type { BakedKind, BakedVersions } from '../src/state/bakedUrls.ts';
import { headFor, sitemapOf } from './page-head.ts';
import { missingFrom, preloadsOf, type Preloads } from './preloads.ts';

/** What a static host sends for an address that is no file. */
const NOT_FOUND = '404.html';

/**
 * The addresses that are a page of their own beside the garden's: each model's and the app's other
 * pages. A static host answers `/fold/<id>` with the file `fold/<id>.html`, without a redirect and
 * with status 200.
 */
const addressesOf = (ids: readonly string[]): string[] => [
  ...ids.map((id) => ROUTES.fold.replace(':id', id)),
  ROUTES.credits,
  ROUTES.choose,
  ROUTES.square,
];

const FONT = /shippori-mincho-latin-400-normal-[\w-]+\.woff2$/;

/**
 * The side of the empty picture that lets WebKit paint the first words, in pixels: its area must
 * be over 32 by 32. It is laid out and never drawn, and takes no room.
 */
const PAINT_BOX = 64;
const paintBox = `<svg class="paint-box" width="${PAINT_BOX}" height="${PAINT_BOX}" aria-hidden="true"></svg>`;
const PAINT_BOX_STYLE =
  '.paint-box{position:fixed;top:0;left:0;visibility:hidden;pointer-events:none}';

/**
 * Runs right after `#root` is parsed. The landing's address does not name its model. `base` is the
 * folder the site is served from: what follows it is the page's own address.
 */
const pick = (
  base: string,
  landingModel: string,
  preloads: Preloads,
  atEnd: Preloads,
  seenKey: string,
  atRestClass: string,
  stills: Record<string, Record<string, string>>,
  progressKey: string,
  carryOn: Record<string, string>,
  stepMark: string,
): string =>
  // A host also answers the page under its file's name: that is the garden's address too.
  `{const b=${JSON.stringify(base)};` +
  `if(location.pathname===b+"index.html")history.replaceState(history.state,"",b+location.search+location.hash);` +
  `const a=location.pathname,` +
  `p=a.startsWith(b)?a.slice(b.length-1):"",m=/^\\/fold\\/([^/]+)\\/?$/i.exec(p),d=document,` +
  `files=${JSON.stringify(preloads)},ends=${JSON.stringify(atEnd)},id=p==="/"?${JSON.stringify(landingModel)}:m&&m[1];` +
  // The first page's still is the view the scene will open on: the crane at rest for a visitor
  // who has seen it fold or asks for reduced motion (src/ui/Landing.tsx decides the same way).
  `try{if(localStorage.getItem(${JSON.stringify(seenKey)})==="1"||` +
  `matchMedia("(prefers-reduced-motion: reduce)").matches)` +
  `d.documentElement.classList.add(${JSON.stringify(atRestClass)})}catch{}` +
  // The entry script did not come, or cannot run here: the page says so. The app takes the
  // template away as it starts, and from then on answers for itself.
  // A preload that did not come is marked, here and for as long as the page lives: "Try again"
  // asks for those addresses afresh before it loads the page (src/ui/notices.ts).
  `addEventListener("error",e=>{if(e.target.tagName==="LINK")e.target.setAttribute(${JSON.stringify(FAILED_MARK)},"");` +
  `const t=d.getElementById("shell-failed");` +
  `if(t&&(e.target===window||e.target.tagName==="SCRIPT")){` +
  `d.getElementById("root").replaceChildren(t.content);t.remove()}},true);` +
  // A page that comes into sight before the app has arrived starts its waiting line afresh: time
  // in a tab nobody looked at is no wait. The app then counts for itself (src/ui/waitSign.ts).
  `d.addEventListener("visibilitychange",()=>{if(!d.hidden&&d.getElementById("shell-failed"))` +
  `for(const w of d.querySelectorAll(".wait-sign"))for(const f of w.getAnimations())` +
  `f.startTime=d.timeline.currentTime});` +
  `if(p.replace(/\\/$/,"")===${JSON.stringify(ROUTES.credits)})` +
  `d.getElementById("root").append(d.getElementById("shell-credits").content);` +
  `if(Object.hasOwn(files,id)){` +
  `d.getElementById("root").append(d.getElementById("shell-"+(m?"tutorial":"landing")).content);` +
  // A visitor who left a model part way finds the way back into it among the first words, where
  // the others are told what to have at hand (src/ui/Landing.tsx has the same two).
  `const counts=JSON.parse(d.getElementById(${JSON.stringify(STEP_COUNTS_ID)}).textContent);` +
  `if(!m)try{const o=(${latestOf.toString()})(JSON.parse(localStorage.getItem(${JSON.stringify(progressKey)}))||{},` +
  `i=>Object.hasOwn(counts,i)?counts[i]:void 0);` +
  `if(o){const l=d.createElement("a");l.className="landing-watch landing-carry";` +
  `l.href=b+${JSON.stringify(ROUTES.fold.slice(1))}.replace(":id",o.id)+"?step="+o.step;` +
  `l.textContent=${JSON.stringify(carryOn)}[o.id].replace(${JSON.stringify(stepMark)},o.step);` +
  `d.querySelector(".landing-ready").replaceWith(l)}}catch{}` +
  // The page's still, which the styles have just chosen for this screen and visit, is asked
  // for now and ahead of the rest: a background picture is otherwise asked for late and last.
  // A model's page takes its opening still for this screen's shape (src/stills/index.ts does
  // the same once the app is here).
  // Only where the visit opens on the sheet or the first step (a `?step=` from 1 wins, else the
  // saved step); further on, the ground is the stone's tone, and on the finished model the
  // plain pale ground (the build has counted each model's steps). A turned screen takes its own
  // shape's still, for as long as these words are the page's.
  `const g=d.querySelector(m?".tutorial":".landing"),qs=${JSON.stringify(STILL_SHAPES)},` +
  `sp=new URLSearchParams(location.search).get("step")||"";let sv={};` +
  `if(m)try{sv=JSON.parse(localStorage.getItem(${JSON.stringify(progressKey)}))[id]||sv}catch{}` +
  `const w=m&&(${openingKind.toString()})(/^\\d+$/.test(sp)?+sp:0,sv.step|0,sv.finished===!0,` +
  `counts[id]||0),` +
  `put=()=>{const h=qs.find(q=>matchMedia(q[1]).matches),` +
  `u=h&&(${JSON.stringify(stills)}[id]||{})[h[0]];` +
  `if(u&&g.isConnected)g.style.setProperty(${JSON.stringify(STILL_PROPERTY)},'url("'+u+'")')};` +
  `if(w==="later")g.dataset.ground="stone";else if(w==="sheet"){put();` +
  `for(const q of qs)matchMedia(q[1]).addEventListener("change",put)}` +
  `const s=/url\\("(.+)"\\)/.exec(getComputedStyle(g).backgroundImage);` +
  `if(s){const l=d.createElement("link");l.rel="preload";l.as="image";l.fetchPriority="high";` +
  `l.href=s[1];d.head.append(l)}` +
  `for(const href of (w==="finished"||!m&&d.documentElement.classList.contains(${JSON.stringify(atRestClass)})?ends:files)[id]){const l=d.createElement("link");` +
  // As the app asks for them later: an import, and a plain `fetch`, whose mode is `cors`.
  `if(href.endsWith(".js"))l.rel="modulepreload";else{l.rel="preload";l.as="fetch";l.crossOrigin=""}` +
  `l.href=href;d.head.append(l)}}}`;

/** Puts the site's name into index.html, on the development server too. */
export function siteName(): Plugin {
  return {
    name: 'site-name',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => html.replaceAll('%SITE_NAME%', () => SITE_NAME),
    },
  };
}

/** The part of a policy one inline block needs: its text's hash. */
const hashOf = (html: string, tag: 'style' | 'script'): string => {
  const text = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(html)?.[1] ?? '';
  return `'sha256-${createHash('sha256').update(text).digest('base64')}'`;
};

export function pageShell(): Plugin {
  let config: ResolvedConfig;
  /** The entry's stylesheets, by file name. */
  let styles: string[] = [];
  let preloads: Preloads;
  /** The same for a visit that opens on the finished model (src/state/finished.ts). */
  let atEnd: Preloads;
  /** The models the site has. */
  let ids: string[] = [];
  /** The folder the build was written to, once it has been. */
  let written: string | null = null;
  // Loaded by Node when the build needs them, and not imported above: Vite would count them as
  // part of its configuration, and restart the development server at every edit of a number.
  const source = (file: string): string => pathToFileURL(join(config.root, file)).href;
  return {
    name: 'page-shell',
    apply: 'build',
    configResolved(resolved) {
      config = resolved;
    },
    generateBundle: {
      order: 'pre',
      handler(_, bundle) {
        // Vite links these from the page and asks for them again beside every lazy chunk: with
        // the styles in the page, neither may name the file.
        styles = [];
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== 'chunk' || !chunk.isEntry) continue;
          const own = chunk.viteMetadata?.importedCss;
          styles.push(...(own ?? []));
          own?.clear();
        }
      },
    },
    transformIndexHtml: {
      order: 'post',
      async handler(html, { bundle }) {
        const { base } = config;
        const files = Object.values(bundle ?? {});
        const sheet = files.find((f) => f.fileName === styles[0]);
        const font = files.find((f) => FONT.test(f.fileName));
        if (styles.length !== 1 || sheet?.type !== 'asset' || !font) {
          throw new Error(
            'page-shell: expected one stylesheet and the Latin font file in the build',
          );
        }
        const css = String(
          typeof sheet.source === 'string' ? sheet.source : new TextDecoder().decode(sheet.source),
        ).trim();
        const fontUrl = base + font.fileName;
        if (!css.includes(fontUrl)) {
          throw new Error(`page-shell: the stylesheet does not ask for ${fontUrl}`);
        }
        if (/<\/style/i.test(css)) throw new Error('page-shell: the stylesheet would end early');
        const { tokenVars } = (await import(
          source('src/design/cssVars.ts')
        )) as typeof import('../src/design/cssVars.ts');
        // The table the app's own code was built with (vite.config.ts), so the two cannot differ.
        const versions = JSON.parse(
          String(config.define?.BAKED_FILE_VERSIONS ?? '{}'),
        ) as BakedVersions;
        const { LANDING } = (await import(
          source('src/design/pages.ts')
        )) as typeof import('../src/design/pages.ts');
        const { SEEN_KEY, AT_REST_CLASS } = (await import(
          source('src/state/seenKey.ts')
        )) as typeof import('../src/state/seenKey.ts');
        const { module: words } = await runnerImport<{
          ids: string[];
          stepCounts: Record<string, number>;
          carryOn: Record<string, string>;
          STEP_MARK: string;
          landing: (siteBase: string) => ReactElement;
          tutorial: (siteBase: string) => ReactElement;
          credits: (siteBase: string) => ReactElement;
          failed: ReactElement;
        }>(join(config.root, 'src/ui/firstWords.tsx'), { configFile: false, root: config.root });
        const landing = renderToStaticMarkup(words.landing(base));
        const tutorial = renderToStaticMarkup(words.tutorial(base));
        const failed = renderToStaticMarkup(words.failed);
        const credits = renderToStaticMarkup(words.credits(base));
        if (!landing || !tutorial || !failed || !credits)
          throw new Error('page-shell: a page has no first words');
        ids = words.ids;
        const asks = (kinds: BakedKind[]): Preloads =>
          preloadsOf(bundle!, config, words.ids, kinds, versions);
        preloads = asks(['motions', 'framing']);
        atEnd = asks(['finished', 'framing']);
        // Each model's opening stills, by shape, at the addresses the build gave them.
        const stills: Record<string, Record<string, string>> = {};
        for (const id of words.ids) {
          for (const [shape] of STILL_SHAPES) {
            const from = `src/stills/${stillFile(id, shape)}`;
            const file = files.find(
              (f) => f.type === 'asset' && f.originalFileNames.includes(from),
            );
            if (!file) {
              throw new Error(
                `page-shell: ${id} has no opening still for the ${shape} shape (${from}): ` +
                  'make the stills (npm run shots -- --set=stills)',
              );
            }
            (stills[id] ??= {})[shape] = base + file.fileName;
          }
        }
        const counts = words.stepCounts;
        const tokens = Object.entries(tokenVars())
          .map(([name, value]) => `${name}:${value}`)
          .join(';');
        delete bundle![sheet.fileName];
        const head =
          `    <link rel="preload" href="${fontUrl}" as="font" type="font/woff2" crossorigin />\n` +
          `    <style>:root{${tokens}}${css}${PAINT_BOX_STYLE}</style>\n`;
        const body =
          `<div id="root"></div>\n    ${paintBox}\n    <template id="shell-landing">${landing}</template>\n` +
          `    <template id="shell-tutorial">${tutorial}</template>\n` +
          `    <template id="shell-credits">${credits}</template>\n` +
          `    <template id="shell-failed">${failed}</template>\n` +
          `    <script type="application/json" id="${STEP_COUNTS_ID}">${JSON.stringify(counts)}</script>\n` +
          `    <script>${pick(base, LANDING.modelId, preloads, atEnd, SEEN_KEY, AT_REST_CLASS, stills, PROGRESS_KEY, words.carryOn, words.STEP_MARK)}</script>`;
        // Replaced by function: a `$` in the styles is a `$`.
        const out = html
          .replace(/ *<script type="module"/, (m) => head + m)
          .replace('<div id="root"></div>', () => body);
        if (!out.includes(head) || !out.includes(body)) {
          throw new Error('page-shell: index.html has no place for the styles or the first words');
        }
        if (!/<noscript>[\s\S]*?<p[\s\S]*?<\/noscript>/.test(out)) {
          throw new Error('page-shell: index.html says nothing to a browser that runs no script');
        }
        return out;
      },
    },
    writeBundle(options, bundle) {
      const out = options.dir ?? join(config.root, config.build.outDir);
      const missing = [preloads, atEnd].flatMap((p) => missingFrom(out, config.base, p));
      if (missing.length) {
        this.error(`page-shell: the page asks for files not in the build: ${missing.join(', ')}`);
      }
      const page = bundle['index.html'];
      if (page?.type !== 'asset') return;
      const html = String(page.source);
      written = out;
      config.logger.info(
        `Content-Security-Policy: style-src 'self' ${hashOf(html, 'style')}; ` +
          `script-src 'self' ${hashOf(html, 'script')}`,
      );
    },
    // After every plugin has written, so the copies are the page exactly as it is sent, whatever
    // another plugin did to it last.
    closeBundle: {
      order: 'post',
      async handler() {
        const out = written;
        written = null;
        if (!out || !existsSync(join(out, 'index.html'))) return;
        // A host with no rule for addresses that are not files (GitHub Pages) answers them with
        // this file. It is the page itself: its script picks the words from the address.
        copyFileSync(join(out, 'index.html'), join(out, NOT_FOUND));
        // A model's address is a real page as well, so a link to it is answered as found, and so
        // are the app's others: the same page, with a head that says what that address is
        // (scripts/page-head.ts). Any other address under the site still gets the file above.
        const html = readFileSync(join(out, 'index.html'), 'utf8');
        const addresses = addressesOf(ids);
        mkdirSync(join(out, 'fold'), { recursive: true });
        for (const address of addresses)
          writeFileSync(join(out, `${address}.html`), await headFor(html, address, config.root));
        const sitemap = sitemapOf(['/', ...addresses]);
        if (sitemap) writeFileSync(join(out, 'sitemap.xml'), sitemap);
      },
    },
  };
}
