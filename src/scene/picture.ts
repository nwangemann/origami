// A picture of the scene as it stands, as a PNG file. The canvas keeps no picture between frames
// (`RENDERER` in `renderer.ts`), so the scene is drawn once more and read in the same turn. No
// three: a page asks for the picture without the scene's code.

let drawNow: (() => HTMLCanvasElement) | null = null;

/** The stage says how it draws itself afresh; the returned function takes that back. */
export function setPictureSource(draw: () => HTMLCanvasElement): () => void {
  drawNow = draw;
  return () => {
    if (drawNow === draw) drawNow = null;
  };
}

/**
 * The scene as a PNG at the canvas's own resolution, or null when it cannot be drawn or read.
 * `finish` may lay the scene's picture on a canvas of its own, with more around it; it runs in the
 * same turn, while the scene's canvas still holds its picture.
 */
export function takePicture(
  name: string,
  finish?: (scene: HTMLCanvasElement) => HTMLCanvasElement | null,
): Promise<File | null> {
  return new Promise((done) => {
    if (!drawNow) {
      done(null);
      return;
    }
    const scene = drawNow();
    const picture = finish ? finish(scene) : scene;
    if (!picture) {
      done(null);
      return;
    }
    // The canvas is copied as this is called; only the writing of the file comes later.
    picture.toBlob(
      (blob) => done(blob && new File([blob], name, { type: PICTURE_TYPE })),
      PICTURE_TYPE,
    );
  });
}

export const PICTURE_TYPE = 'image/png';
