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

/** The scene as a PNG at the canvas's own resolution, or null when it cannot be drawn or read. */
export function takePicture(name: string): Promise<File | null> {
  return new Promise((done) => {
    if (!drawNow) {
      done(null);
      return;
    }
    // The canvas is copied as this is called; only the writing of the file comes later.
    drawNow().toBlob(
      (blob) => done(blob && new File([blob], name, { type: PICTURE_TYPE })),
      PICTURE_TYPE,
    );
  });
}

export const PICTURE_TYPE = 'image/png';
