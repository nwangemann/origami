# 3. FOLD as the data format

## Context

Crease patterns need a file format other tools can read. Models need an authoring form that gives exact geometry and hot reload.

## Decision

- **FOLD** (JSON) is the export format. The project's own fields use the `origami:` namespace.
- Models are written as TypeScript scripts over a builder ([authoring](../authoring.md)) and compiled at runtime. `npm run export:fold` writes `.fold` files from them.

## Consequences

Exports open in other FOLD tools. Scripts keep fold lines exact, reload at once in the lab, and read as the sequence a person follows. FOLD is not an input: the script is the source.
