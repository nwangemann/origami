// The sample card a finished model holds in its pockets: a sun, hills of rings like raked sand and
// a paper crane, drawn in the palette on a canvas, with the soft shade the card throws round itself
// and the pockets throw on it in the same picture. No image file.
import {
  BufferGeometry,
  CanvasTexture,
  Float32BufferAttribute,
  MeshStandardMaterial,
  SRGBColorSpace,
} from 'three';
import type { CardPlace } from '../../models/site.ts';
import { CARD_LOOK, PAPER, WASHI } from './numbers.ts';
import { washiBump } from './washi.ts';

const TURN = Math.PI * 2;

/** A flat sheet a little wider than the card, for its shade, with its corners cut in the pockets. */
export function makeCardGeometry({ half, height, mouth }: CardPlace): BufferGeometry {
  const [x, z] = [half[0] + CARD_LOOK.shadeReach, half[1] + CARD_LOOK.shadeReach];
  const reach = mouth + CARD_LOOK.tuck;
  const [cx, cz] = [reach - z, reach - x];
  // Round the outline from above, right far corner first.
  const rim = [
    [x, -cz],
    [cx, -z],
    [-cx, -z],
    [-x, -cz],
    [-x, cz],
    [-cx, z],
    [cx, z],
    [x, cz],
  ] as const;
  const at = rim.flatMap(([px, pz]) => [px, height, pz]);
  const uv = rim.flatMap(([px, pz]) => [(px / x + 1) / 2, (1 - pz / z) / 2]);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(at, 3));
  geometry.setAttribute(
    'normal',
    new Float32BufferAttribute(
      rim.flatMap(() => [0, 1, 0]),
      3,
    ),
  );
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setIndex(rim.slice(2).flatMap((_, k) => [0, k + 1, k + 2]));
  return geometry;
}

type Pen = CanvasRenderingContext2D;

function disc(pen: Pen, x: number, y: number, r: number, color: string): void {
  pen.fillStyle = color;
  pen.beginPath();
  pen.arc(x, y, r, 0, TURN);
  pen.fill();
}

/** The card's own picture, one unit its height, its middle at the origin, y up. */
function drawPicture(pen: Pen, wide: number): void {
  const { ground, frame, sky, sun, hills, ring, crane, blossom } = CARD_LOOK;
  pen.fillStyle = ground;
  pen.fillRect(-wide / 2, -0.5, wide, 1);
  const [w, h] = [wide - 2 * frame.inset, 1 - 2 * frame.inset];
  pen.save();
  pen.beginPath();
  pen.rect(-w / 2, -h / 2, w, h);
  pen.clip();
  pen.fillStyle = sky;
  pen.fillRect(-w / 2, -h / 2, w, h);
  disc(pen, ...sun.at, sun.radius, sun.color);
  for (const hill of hills) {
    const [x, y] = hill.at;
    disc(pen, x, y, hill.radius, hill.color);
    pen.strokeStyle = ground;
    pen.lineWidth = ring.line;
    for (let r = hill.radius - ring.step / 2; r > 0; r -= ring.step) {
      pen.beginPath();
      pen.arc(x, y, r, 0, TURN);
      pen.stroke();
    }
  }
  for (const [x, y, size] of blossom.at) {
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TURN + TURN / 4;
      disc(pen, x + Math.cos(a) * size, y + Math.sin(a) * size, size * 0.62, blossom.color);
    }
    disc(pen, x, y, size * 0.6, blossom.color);
    disc(pen, x, y, size * 0.3, blossom.heart);
  }
  for (const { tone, corners } of crane.facets) {
    pen.beginPath();
    for (const [x, y] of corners) {
      pen.lineTo(crane.at[0] + x * crane.size, crane.at[1] + y * crane.size);
    }
    pen.closePath();
    pen.fillStyle = crane.tones[tone];
    pen.fill();
  }
  pen.restore();
  pen.strokeStyle = frame.color;
  pen.lineWidth = frame.line;
  pen.strokeRect(-w / 2, -h / 2, w, h);
}

function drawCard({ half, mouth }: CardPlace): HTMLCanvasElement {
  const { widthPx, shadeReach, shade, mouthReach, mouthShade } = CARD_LOOK;
  const [x, z] = [half[0] + shadeReach, half[1] + shadeReach];
  const px = widthPx / (2 * x);
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = Math.round(2 * z * px);
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('sample card: no 2D canvas');
  // From here on in meters from the card's middle, y up.
  pen.setTransform(px, 0, 0, -px, canvas.width / 2, canvas.height / 2);
  // The card's shade on the paper round it: the shadow of a rectangle that the card then covers.
  pen.save();
  pen.shadowColor = `rgb(0 0 0 / ${shade * 2})`;
  pen.shadowBlur = shadeReach * px;
  pen.fillStyle = '#000';
  pen.fillRect(-half[0], -half[1], 2 * half[0], 2 * half[1]);
  pen.restore();
  pen.save();
  pen.scale(2 * half[1], 2 * half[1]);
  drawPicture(pen, half[0] / half[1]);
  pen.restore();
  // The pockets' shade, deepest at each mouth and gone a little inside it.
  for (const [sx, sz] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ] as const) {
    const near = mouth / 2;
    const far = near - mouthReach / Math.SQRT2;
    const fade = pen.createLinearGradient(sx * near, sz * near, sx * far, sz * far);
    fade.addColorStop(0, `rgb(0 0 0 / ${mouthShade})`);
    fade.addColorStop(1, 'rgb(0 0 0 / 0)');
    pen.fillStyle = fade;
    pen.beginPath();
    pen.moveTo(sx * half[0], sz * half[1]);
    pen.lineTo(sx * half[0], sz * (2 * far - half[0]));
    pen.lineTo(sx * (2 * far - half[1]), sz * half[1]);
    pen.closePath();
    pen.fill();
  }
  return canvas;
}

export function makeCardMaterial(place: CardPlace): MeshStandardMaterial {
  const map = new CanvasTexture(drawCard(place));
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = WASHI.anisotropy;
  return new MeshStandardMaterial({
    map,
    transparent: true,
    roughness: PAPER.roughness,
    metalness: PAPER.metalness,
    bumpMap: washiBump(),
    bumpScale: WASHI.bumpScale,
  });
}
