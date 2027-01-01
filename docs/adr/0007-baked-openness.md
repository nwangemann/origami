# 7. The shade between layers is baked per resting state

## Context

Folded paper reads as paper when the faces light cannot reach are darker: under a layer, inside a valley fold, near the stone. Layers lie closer together than a shadow map's texel, so neither the sun's shadow nor a screen-space pass can part them. Casting rays against the mesh can, but takes seconds a pose. A plain value per vertex also turns every layer's outline into a saw-toothed smudge.

## Decision

`npm run bake` computes the openness of every resting state on the drawn mesh and writes `<id>.open.baked.json`. The page draws the paper as if open until the file arrives, then brings the shade in.

Each vertex stores two numbers for each side of the sheet (`src/engine/motion/openness.ts`):

- **`wide`:** the share of short rays that leave the model. It is smooth, so a value a vertex is enough.
- **`edge`:** the signed distance along the paper to a covering layer's outline. Distance to a straight line is linear, so the shader finds the outline sharply in each pixel whatever the triangle size.

During a step the two resting states are mixed. Paper that stays covered all the way (`holds`) keeps its shade; other cover fades out as a flap leaves and in as it lands.

The file is the one baked file that belongs to the drawn mesh, so it also carries what else is read on that mesh and costs the page time to work out: for a model that opens into a shape, how far the paper rises to rest on the slab through the opening (`rests`, with the mesh's size). Filling that table took a fifth to a third of a second on a slowed phone, inside the first pose. A page that folds such a model holds it back for the file a quarter of a second at most once its motions are in; a table that does not fit the mesh, or comes later, is worked out as before.

## Alternatives rejected

- **Rays on the page:** seconds of work on a phone after every step.
- **Covered or open from the layer order alone:** says nothing of valleys or standing models.
- **Cutting or refining the mesh at every outline:** a mesh several times larger, different in each state.
- **For the rise, sampling only each facet's corners:** exact only where no facet bends, which leaves out half the models that open, and not the same to the last bit.
- **For the rise, a file of its own or the motions file:** one more request a model, or a file that not every model has and that is not tied to the drawn mesh.

## Consequences

- Every model has one more file to fetch, under a size budget.
- Values belong to the vertices, so a change to the mesh builder needs a new bake. A file whose vertex counts do not fit is not used.
- A flap in the air has a mixed shade, not a computed one. Near a corner where two outlines meet, covered paper is drawn slightly too open, so the error is hidden under the layer.
