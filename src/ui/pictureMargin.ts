// The saved picture's margin: a narrow strip of washi under the scene with the model's unfolded
// sheet, every crease on it, and the model's name. Nothing of the site stands on it: the picture
// is the visitor's own.
import { SAVED_MARGIN } from '../design/pages.ts';
import { palette, type } from '../design/tokens.ts';
import type { Model } from '../engine/types.ts';
import { pathOf, sheetPattern } from '../print/sheetPattern.ts';

/**
 * The scene's picture with the margin under it, as a new canvas. Every length is a share of the
 * scene's shorter side, so the margin reads the same on a phone's picture and a wide screen's.
 * Null where the browser gives no 2D canvas.
 */
export function withMargin(scene: HTMLCanvasElement, model: Model): HTMLCanvasElement | null {
  const unit = Math.min(scene.width, scene.height);
  const { sheetShare, titleShare, padShare, gapShare, edgeShare, creaseShare } = SAVED_MARGIN;
  const side = unit * sheetShare;
  const [padX, padY] = [unit * padShare.x, unit * padShare.y];
  const { width, height, creases, edge } = sheetPattern(model);

  const picture = document.createElement('canvas');
  picture.width = scene.width;
  picture.height = Math.round(scene.height + side + 2 * padY);
  const ctx = picture.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = palette.washi;
  ctx.fillRect(0, 0, picture.width, picture.height);
  ctx.drawImage(scene, 0, 0);

  // The sheet, its longer side `side`, in the middle of the margin's height.
  const middle = scene.height + padY + side / 2;
  ctx.save();
  ctx.translate(padX, middle - (height * side) / 2);
  ctx.strokeStyle = palette.stone;
  ctx.lineCap = 'square';
  ctx.lineWidth = Math.max(1, unit * edgeShare);
  ctx.stroke(new Path2D(pathOf(edge, side)));
  ctx.lineWidth = Math.max(1, unit * creaseShare);
  ctx.stroke(new Path2D(pathOf(creases, side)));
  ctx.restore();

  ctx.fillStyle = palette.sumi;
  ctx.font = `${unit * titleShare}px ${type.family}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(model.title, padX + width * side + unit * gapShare, middle);
  return picture;
}
