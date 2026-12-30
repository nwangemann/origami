# 25. Two menus for many models: a list beside the paper, a strip under it

- Amends: [ADR 17](0017-the-chooser-turns-the-paper.md)

## Context

[ADR 17](0017-the-chooser-turns-the-paper.md) says how the finished model is turned in the hand. The menu that puts another model in its place was a row of names, which suited eight models. With 38 a row no longer fits a phone, and a grid that opens over the page hides the model, which is what a visitor chooses by.

A computer has a mouse and room beside the paper. A phone has neither, and its thumb reaches the foot of the screen. One layout cannot serve both well: rows close enough to show every name at once are 26 px high, which a mouse can hit and a finger cannot.

## Decision

**The chooser has two menus, and neither ever covers the model.** The camera fits the paper into the part of the page that the menu and the words leave free (`setCameraInset`).

**The pointer decides, not the width alone.** A screen with a mouse and at least 900 by 500 px has the list, and more is asked where the visitor's default font size is larger; every other screen, a large touch screen included, has the strip (`CHOOSER.listMedia`, `src/ui/menuLayout.ts`).

**The list** (`src/ui/ModelList.tsx`) stands beside the paper the whole time: every model by name, the favorites first and the rest under their kinds, with a small picture and a mark for its level.

- A mouse that rests on a name puts that model on the stone to look at. A click keeps it, and leaving the list without one gives the kept model back. The card always names the model that "Fold this" folds.
- For the keys the list is one stop. The arrows move through names and columns, Page Up and Page Down through groups, Home and End to the ends. Letters typed anywhere on the page find a name.
- Only a mouse that moves starts a look. A list that the keys scroll under a mouse at rest changes nothing.
- When the names need more height than there is, the list scrolls inside its own frame. The scroll bar has the list's right margin to itself and the columns keep a width of their own, so no kind of bar moves a row or covers a mark. Names fade at an edge that more of them lie beyond, where the browser ties animations to scrolling.

**Favorites** (`src/models/favorites.ts`) are five models picked by hand, the crane first: the site counts nothing, so what is popular is a choice and not a measure. They open the list with larger pictures, the strip's order and the phone's sheet. Each stands there only and not again under its kind, so every name is in the menu once. After them the order is worked out: simple and short first (`src/models/order.ts`).

**The strip** (`src/ui/ModelStrip.tsx`) lies over the words: the model on the stone between its neighbors, and a button that opens a sheet of all of them.

- A quick stroke sideways on the model goes to a neighbor. A slower drag turns the paper, as before.
- The strip follows the menu's own order, the favorites and then simple and short first, so the next picture is the next thing to try.
- The sheet covers the words and never the model: the lower part of an upright screen, the left of a sideways one (at least 500 px wide and under 500 px high), where the strip and the words stand in a column at the left too. It has the favorites, then the rest by kind, with a row that jumps to each. Picking a model closes it and moves the focus to the way into the fold.
- The sheet's contents are made when it is first opened, so a first visit does not ask for its pictures.

**Where the chooser opens** (`src/ui/chooserLanding.ts`). The address comes first, then the model last in sight on this visit. After those, a returning visitor finds the model left part way last; with none, the first one not yet folded after the one folded last. A first visit opens on the crane, which is the garden's paper and so stays in sight from the landing page (ADR 18). "Start here" marks the kite (`CHOOSER.startHereId`), the shortest of the simple folds, wherever it stands in the menu. Begin follows the same rule. The marks for folded and part-way models come from the places already kept on the device; nothing more is stored.

**Two sets of small pictures** (`src/pictures/52/` and `128/`), drawn at twice the size they are shown at or a little more. A build fails when one is missing.

## Alternatives rejected

- **One strip and one sheet for every screen:** a strip of five shows an eighth of the models, and a sheet over a computer's page hides the paper for no gain.
- **The list on a large touch screen:** its rows are too low for a finger, and taller ones no longer show every name at once.
- **Names without pictures:** a column of words in which a model is hard to find by eye.
- **Grouping by level:** the models fall into two large groups, which narrows nothing. The level is a mark on each model instead.
- **Favorites listed again under their kinds:** five names would stand in the list twice, and the arrows would pass them twice.
- **A strip that goes kind by kind:** the kinds are one press away in the sheet, and the order by difficulty would be shown nowhere.
- **Opening on the first model of the menu:** the garden's crane would leave the screen between the two pages.
- **The full-size pictures in the menu:** more than three times the bytes of the 52 px set.

## Consequences

- Any model is two clicks from "Fold this" on a computer, and at most four presses on a phone.
- Each model looked at fetches its finished pose, so a mouse that rests on many names or a run of swipes costs a request each.
- The list holds about 40 names without scrolling at 1024 by 768. Past that it scrolls, or needs a third column.
- On a low sideways screen a long sentence does not fit beside its model: it scrolls in the column, and its last whole line fades.
- The address names the model once the choice has settled (`CHOOSER.addressAfterMs`), since WebKit throws when a held key writes it at every change.
- `CHOOSER.listMedia` and one query in `src/index.css` ask for the same screens and must stay the same.
