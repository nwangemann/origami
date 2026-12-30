import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  chooserStill,
  layStill,
  type ChooserStill as Still,
  type FreePart,
} from '../stills/choose.ts';
import { shapeNow, watchShapes } from '../stills/shapeNow.ts';
import { CHOOSER_WIDER } from '../stills/shapes.ts';

/**
 * The still of the model `id` under the chooser's scene, laid where the live model will stand.
 * `known`: the visitor has turned a model before, and no hint takes room. Another model's takes its place once it can be painted, so the ground is never bare between two.
 */
export function ChooserStill({ id, known, free }: { id: string; known: boolean; free: FreePart }) {
  const screen = useSyncExternalStore(watchShapes, shapeNow);
  // Read as the page is laid out: `free` changes with the window, and this is read again with it.
  const shape =
    screen === 'wide' && matchMedia(CHOOSER_WIDER[1]).matches ? CHOOSER_WIDER[0] : screen;
  const [still, setStill] = useState<Still | null>(null);
  useEffect(() => {
    const next = chooserStill(id, shape, known);
    if (!next) return;
    let live = true;
    const image = new Image();
    image.src = next.url;
    image.decode().then(
      () => {
        if (live) setStill(next);
      },
      // Without it the page opens on its plain ground.
      () => {},
    );
    return () => {
      live = false;
    };
  }, [id, shape, known]);
  if (!still) return null;
  const at = layStill(still, free);
  const url = `url("${still.url}")`;
  return (
    <div
      className="chooser-ground"
      style={{
        // The still in its place, and under it the same one over the whole page, for the edges it
        // does not reach.
        backgroundImage: `${url}, ${url}`,
        backgroundPosition: `${at.left}px ${at.top}px, 0 0`,
        backgroundSize: `${at.width}px ${at.height}px, 100% 100%`,
      }}
    />
  );
}
