# 35. An identity drawn from the mark

## Context

The site had a mark ([ADR 34](0034-the-mark-is-the-crane-over-its-sheet.md)) and showed it only as an icon. Its pages had a palette, one typeface and a garden, and nothing that said whose pages they were: a printed page, a saved picture and a shared link's picture carried no sign of the site, and the interface's sheets and signs were a generic kit laid over the scene. The fold is the product, so whatever the identity adds may not compete with it: nothing new may move, nothing may take the accent from the fold line, and no line may be taken for a crease.

## Decision

- **The mark is always the whole one.** A sheet, every crease of the crane, and the crane. Its lines thin with its size only down to a held weight, so the creases stay in sight at 40 px, the smallest a page shows. The plain cut is for a browser's tab and nothing else.
- **A lockup with the name.** The mark beside the site's name in the name's own setting, capitals set wide, in three sizes on the type scale, or the name under the mark where the place is square. It stands where a name is due: the first page's sheet of words, the credits' head, a page that is not there, a printed page's head and foot, and the corner of a shared link's picture.
- **A model's own sheet is a thing to keep.** The finished card, the printed page's head and a saved picture's margin show the model's unfolded sheet with every crease, drawn from the same crease pattern the engine holds. It is in `stone`, it is whole, and it leads nowhere: it is not a progress mark.
- **A saved picture is the visitor's.** Its margin holds the model's sheet and name and nothing of the site: no mark, no name, no address.
- **Sheets and signs speak paper.** Every sheet of words over the scene has one drawn hairline edge, as a sheet laid down has. Signs are straight strokes of one weight with square ends, as creases are.
- **One family of indigo.** The mark's four tones are the palette's `indigo` family, the paper's own color among them. Indigo lies on `washi` only.
- **The crease lattice for a page without a scene.** The crane's pattern as far as the bird base, sheet beside mirrored sheet, in hairlines, behind the blank page and the credits' head. Never over the scene or beside a drawing of a fold.

## Alternatives rejected

- **The crease pattern as a step's progress mark, lighting crease by crease:** a second thing to read beside the paper, and a wrong one on steps that add no crease.
- **A seal in the accent on what the visitor keeps:** the accent belongs to the fold line and the current step.
- **A frame and the site's name on a saved picture:** the picture would advertise the site from the visitor's own camera roll.
- **A page that parts along a fold line between pages:** a second fold on screen, competing with the one being taught.

## Consequences

- The lockup on a shared link's picture lies over the scene, on a sheet of its own, and overlaps an edge of some wide models. Its size is one number (`PREVIEW_CORNER`).
- The link previews and the README's pictures are made by script and made again when the mark, the lockup or a surface they show changes.
- A saved picture is composed on a second canvas in the turn the scene is drawn, so it costs one more copy of the picture in memory while the file is written.
- A new place for the mark takes a lockup size from `LOCKUP`, never a size of its own, and never the plain cut.
