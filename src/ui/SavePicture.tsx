import { useState } from 'react';
import type { Model } from '../engine/types.ts';
import { PICTURE_TYPE, takePicture } from '../scene/picture.ts';
import { withMargin } from './pictureMargin.ts';

/** Whether this browser hands files on to other apps: asked with a file of the picture's kind. */
function sharesPictures(): boolean {
  const file = new File([], 'picture.png', { type: PICTURE_TYPE });
  return navigator.canShare?.({ files: [file] }) ?? false;
}

function download(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  // A later turn: the browser has taken the address up by then.
  setTimeout(() => URL.revokeObjectURL(url));
}

/** Hands the picture on. A visitor who closes the sheet wants no file; a refusal saves one. */
async function share(file: File): Promise<void> {
  try {
    await navigator.share({ files: [file] });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return;
    download(file);
  }
}

/**
 * The finished model as it stands in the garden, turned as the visitor has turned it, as a
 * picture with the model's sheet and name in a margin under it: to the browser's share sheet where
 * it takes files, else as a download.
 */
export function SavePicture({ model }: { model: Model }) {
  const [shares] = useState(sharesPictures);
  const [failed, setFailed] = useState(false);
  const save = async (): Promise<void> => {
    const file = await takePicture(`origami-${model.id}.png`, (scene) => withMargin(scene, model));
    setFailed(!file);
    if (!file) return;
    if (shares) await share(file);
    else download(file);
  };
  return (
    <button type="button" className="tutorial-picture" onClick={() => void save()}>
      {failed ? 'No picture was made. Try again' : shares ? 'Share a picture' : 'Save a picture'}
    </button>
  );
}
