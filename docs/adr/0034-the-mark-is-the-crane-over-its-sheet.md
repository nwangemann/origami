# 34. The mark is the crane over its sheet

## Context

The site's icon was a square folded once along its diagonal: it said "paper", and nothing of what the site does. A site that works without a connection ([ADR 31](0031-the-site-without-a-connection.md)) is also one a visitor may want on a home screen, and for that a browser asks for a manifest and larger icons.

## Decision

- **One picture of what the site does.** A square sheet, every crease of the crane on it in hairlines, and the folded crane over it in indigo panels.
- **Drawn from the engine's own states.** `npm run mark` (`scripts/mark.ts`) compiles the crane, takes the creases from its crease pattern and the crane's corners from the flat state just before the wings open, and writes the files. Each corner it names is looked up in that state, so a crane folded another way stops the script instead of leaving an icon that no longer matches.
- **Four tones of one color.** The panels are the four tones of the `indigo` family in `src/design/tokens.ts`, `ai` among them; the sheet is `washi`, its edge and creases `stone`. The accent is left out, since it belongs to the fold line.
- **A reduced cut at 32 px and under.** Creases a tenth of a pixel wide only gray the sheet. The tab's icon is the plain sheet with a heavier edge and the crane in one tone, nearly as wide as the sheet.
- **Installable through a manifest.** `manifest.webmanifest` names the site, its washi ground, and three icons: 192 px, 512 px, and a 512 px one that keeps the mark inside the middle 80% for a device that cuts its icons to a shape. Its addresses are relative to its own, so it holds in whichever folder the site is served from ([ADR 13](0013-a-static-host-in-a-folder.md)). The installed site opens at the first page in a window of its own.
- **Kept by the worker, network first.** The icons and the manifest keep their names from build to build, so the service worker asks the network for them and sends its kept copy only when no answer comes, as it does for a page.

## Alternatives rejected

- **The crane alone:** it says origami, and nothing of a sheet that becomes one fold by fold.
- **The finished crane with its wings open:** it would have to be drawn by hand, since a flat picture of a standing model is no state of the engine.
- **One picture at every size:** at 16 px the creases blur to gray and the crane is a few pixels wide.
- **Hashed names for the icons:** the manifest and a home screen hold an icon's address for as long as the site is installed.

## Consequences

- The committed files are made by the script. After a change to the crane's folds, the palette or the site's name, run it again and look at the result.
- The PNG files are drawn by the browser Playwright installs, so their bytes may differ from one machine to another though the picture is the same.
- The mark's panels are named corner by corner in the script. One corner is not the engine's: the head's panel reaches to a point on the neck's lower edge, which gives the head its width. The crane is also drawn about a third larger than it would lie on a sheet of that size.
- A browser decides by itself whether and how it offers to install the site. Nothing on a page asks for it.
