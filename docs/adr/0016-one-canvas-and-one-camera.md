# 16. One canvas and one camera above the pages

## Context

A scene mounted by each page throws away the WebGL context, the compiled shaders and the drawn garden at every change of page, and the next page stalls while they are made again. Browsers also limit how many contexts may exist. With one canvas there is one camera, and two components that both move it undo each other's work.

## Decision

**The canvas belongs to the app** (`src/ui/SceneRoot.tsx`), not to a route. A page states the view and model it shows (`src/state/scene.ts`) and takes the canvas's element into its own layout (`src/ui/SceneSlot.tsx`). A canvas moved within a document keeps its context, and the page keeps its own layers and gestures.

**Each request is a numbered visit.** The paper, clocks and camera start afresh, and the canvas stays hidden until the visit's first frame. A passage is the exception ([ADR 18](0018-a-passage-between-two-pages.md)).

**`CameraDirector` alone moves the scene's camera.** Each view places an _eye_, a camera that draws nothing (`src/scene/cameraViews.ts`), and the director follows it. The orbit controls are given the eye too, so a visitor's hand is one more input.

## Alternatives rejected

- **A fixed canvas behind the pages:** the pages' own backgrounds would cover it.
- **A hidden canvas per page:** several contexts and gardens in memory.
- **Every pose through the orbit controls:** the landing would load a library it does not use.
- **A camera per view:** the light, the petals and drawing on demand all read one camera.

## Consequences

- Module state kept between pages must be reset at the start of a visit (`src/state/visit.ts`).
- Code that sets the camera directly is overruled on the next frame: move the eye.
- The canvas's memory is held for as long as the site is open.
