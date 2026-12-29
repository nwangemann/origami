# 18. A passage: one paper across two pages

## Context

The landing, the chooser and a model's page are three routes, but the finished model on the stone is the same paper as the sheet of step 1. Ending the scene with the route shows them as two unrelated pictures. Running back through every step in a second or two joins them, but reads as frantic: the crane passes more than twenty states, each with its own start and stop.

## Decision

**A passage** (`src/state/passage.ts`) carries the paper and the eye from one view to another in the same visit of the scene ([ADR 16](0016-one-canvas-and-one-camera.md)). The page being left hands over its pose and playhead; the page arriving names where the paper ends. The player loads that end state at once, so the new page's words, address and controls are right from the first frame.

**A finished model opens into its sheet in one motion, the bloom.** The bake relaxes several folds at a time, last fold first (`src/engine/motion/bloomSolve.ts`), into `<id>.bloom.baked.json`. Its two ends are the exact resting poses. A passage to or from a step part way runs through the steps instead, as does one whose bloom is late.

**The eye makes room for the paper** (`src/scene/paperRoom.ts`), because paper on its way reaches further than either resting view.

**Mist is the fallback.** With reduced motion, a different model or missing code, the page fades out and the next fades in. One rule decides, for links and Back alike (`src/ui/leaveTo.ts`).

## Alternatives rejected

- **The browser's view transitions, or a still held over the change:** they cross-fade two pictures and cannot fold a paper.
- **One route for all three pages:** the address and history would no longer name pages.
- **Contacts in the bloom's solve:** strong enough to stop layers crossing, they lock the crane half open.

## Consequences

- The bloom is not a motion real paper could make: edges stretch and layers pass through each other for a moment, most in the crane. It is therefore never used to teach a step, and the folds' limits do not apply to it. The guard checks its ends and its recorded strain.
- Crossing layers are drawn in the order of the finished stack (`PAPER.bloomStackMeters`), which hides most of the crossing but not all.
- A page that takes a passage must mount in one commit, so its code is loaded ahead.
- The chooser prepares the model in sight in idle time, so that a tap is answered at once.
