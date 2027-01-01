# 15. The page builds the mesh and fetches the finished pose

## Context

Before paper shows, the page compiles a model's script, builds its mesh and poses it. Posing needs every motion, a rig for all the steps and the shade of every state, even on a page that only shows a finished model. Each part can be computed on the page, moved to a worker, or sent as a file.

## Decision

- **The mesh is built on the page, early.** Building starts while the scene's code is still downloading (`buildMeshAhead` in `src/scene/paper/sharedMesh.ts`), when the page has nothing else to do, and is done once per model.
- **The finished pose is a file.** The bake writes `<id>.end.baked.json`: positions, normals, drawing order, the last step's shade and what the camera fits. A page that opens on a finished model rests from it and brings in the motions in idle time (`src/state/finished.ts`).
- **The file is exact.** The page's own code makes it, and positions and normals keep full precision, so nothing shifts when the motions take over. `npm run guard` poses each model again and compares.

## Alternatives rejected

- **A baked mesh:** on a slow network it takes longer to download than to build.
- **A worker for the mesh:** the scene showed no reliably sooner. The worker compiles the model a second time and adds a script that can fail to load.
- **Rounded numbers in the finished file:** little smaller once compressed, and the paper shifts when the motions arrive.

## Consequences

- The finished file is usually a model's largest, and has its own budget.
- It names the mesh's vertex counts. A page whose mesh differs refuses the file and waits for the motions.
- A move asked for before the motions arrive waits for them.
