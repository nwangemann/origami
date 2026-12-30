# 11. One typeface, sent as one small file from the site

## Context

The words should belong to the garden and not compete with the fold. Shippori Mincho, a quiet Japanese serif under the SIL Open Font License, does that, but its package splits each weight into more than a hundred files, and the stylesheet that lists them would hold up the first words. The site has no telemetry, so no other company's server should see a visit.

## Decision

- **One family, one weight.** Everything is Shippori Mincho at 400. Size, space and tone mark what matters.
- **One file, from the site.** Only the Latin file is imported, and it is preloaded.
- **A stand-in that holds the words' places.** Until the font arrives, a system serif is shown, scaled to its metrics (`src/design/fallback.css`), so words can be read at once and nothing moves.

## Alternatives rejected

- **A font service:** it tells another company about each visit.
- **The package's whole stylesheet:** the browser fetches only the files it needs, but the rules themselves are the cost.
- **A system serif only:** the page would look different on every system.

## Consequences

- Text is limited to the characters in the Latin file. It has no ← (the page turns ↑ on its side), no →, no macrons and no Japanese; the site's Japanese name is a picture ([ADR 19](0019-the-name-in-the-garden-is-two-pictures.md)).
- There is no bold.
