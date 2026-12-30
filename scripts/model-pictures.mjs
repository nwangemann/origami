// The model list's pictures: each published model, finished, drawn from the site's own scene.
//   npm run shots -- --set=models      (writes src/pictures/<id>.webp and its smaller copies)
// scripts/shots.mjs brings the page to the finished model; this file then takes the paper and its
// shadow out of the garden. The paper keeps the garden's light and the angle of its finished view;
// a longer lens keeps small shapes plain. It is drawn without a ground, on transparency, with the
// sun's shadow softened under it, so the picture lies on the card's own washi whatever the row's
// tone.
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { published } from '../src/models/index.ts';
import { SMALL_PICTURES } from '../src/pictures/sizes.ts';

/** How a picture is framed and drawn. Shares are of the picture's side. */
const PICTURE = {
  /** The side in pixels: 72 CSS pixels at three device pixels each. */
  sidePx: 216,
  /** The sides of the copies drawn down from it. */
  smallPx: SMALL_PICTURES,
  /** The camera's distance from the paper's middle, meters. */
  distance: 0.9,
  /** The least and most the camera looks down, degrees, whatever the finished view does. */
  elevationDeg: [20, 70],
  /** The clear margin at the left, the right and the top of the paper's outline. */
  margin: 0.04,
  /** The paper covers at most the area of a square with this side, so that a compact model does
   * not outweigh one with long points. */
  weight: 0.54,
  /** Where the paper's lowest point stands, from the top: the same ground for every model. */
  ground: 0.86,
  /** The shadow: its color and strength, its blur, and how far from the paper's foot it is whole
   * and gone, so that it ends before the picture does; below the foot it is gone at the edge. */
  shadow: { color: '#3a3226', opacity: 0.5, blur: 0.02, whole: 0.15, gone: 0.5 },
  /** WebP quality, 0 to 1. */
  quality: 0.8,
};

/** One page load a model: the finished model on a square page. */
export const pictureJobs = published.map(({ id }) => ({
  model: id,
  playheads: ['end'],
  sizes: ['900x900'],
  dsf: 1,
  picture: true,
  file: `src/pictures/${id}.webp`,
}));

/** Runs in the page: draws the finished paper alone and returns it and its smaller copies as WebP, base64. */
async function draw([fiberUrl, threeUrl, P]) {
  const { _roots } = await import(fiberUrl);
  const THREE = await import(threeUrl);
  const { scene, gl, camera: pageCamera } = [..._roots.values()][0].store.getState();
  // Only the paper both casts a shadow and takes one: the garden casts none, and the petal that
  // stays by a finished model takes none (src/scene/paper/RestingPetal.tsx).
  const paper = [];
  scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.castShadow && o.receiveShadow) paper.push(o);
    else o.visible = false;
  });
  scene.background = null;
  scene.fog = null;
  gl.setClearColor(0x000000, 0);

  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const mesh of paper) {
    const { index, attributes } = mesh.geometry;
    for (let i = 0; i < index.count; i++)
      box.expandByPoint(
        v.fromBufferAttribute(attributes.position, index.getX(i)).applyMatrix4(mesh.matrixWorld),
      );
  }
  const middle = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;

  const eye = new THREE.Spherical().setFromVector3(pageCamera.position.clone().sub(middle));
  const [low, high] = P.elevationDeg.map(THREE.MathUtils.degToRad);
  eye.phi = Math.PI / 2 - THREE.MathUtils.clamp(Math.PI / 2 - eye.phi, low, high);
  eye.radius = P.distance;
  const fov = 2 * THREE.MathUtils.radToDeg(Math.asin(radius / P.distance));
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.05, 10);
  camera.position.setFromSpherical(eye).add(middle);
  camera.lookAt(middle);
  camera.updateMatrixWorld();

  const side = gl.domElement.width;
  /** The scene as it is now, copied before the browser takes the canvas's picture away. */
  const take = () => {
    gl.render(scene, camera);
    const copy = new OffscreenCanvas(side, side);
    copy.getContext('2d').drawImage(gl.domElement, 0, 0);
    return copy;
  };

  // The outline first, then the same view cropped to the picture at the canvas's full size.
  const seen = take().getContext('2d').getImageData(0, 0, side, side).data;
  let [left, right, top, bottom, area] = [side, 0, side, 0, 0];
  for (let i = 0; i < side * side; i++) {
    if (seen[i * 4 + 3] < 128) continue;
    const x = i % side;
    const y = Math.floor(i / side);
    left = Math.min(left, x);
    right = Math.max(right, x + 1);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y + 1);
    area++;
  }
  if (area === 0) throw new Error('no paper in the picture');
  const frame = Math.max(
    (right - left) / (1 - 2 * P.margin),
    (bottom - top) / (P.ground - P.margin),
    Math.sqrt(area) / P.weight,
  );
  camera.setViewOffset(
    side,
    side,
    (left + right - frame) / 2,
    bottom - P.ground * frame,
    frame,
    frame,
  );
  const model = take();

  // The shadow alone: the paper still casts it and is not drawn.
  const { shadow } = P;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShadowMaterial({ color: shadow.color, opacity: shadow.opacity }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  for (const { material } of paper)
    Object.assign(material, { colorWrite: false, depthWrite: false });
  const cast = take();

  const n = P.sidePx;
  const picture = new OffscreenCanvas(n, n);
  const pen = picture.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  pen.filter = `blur(${shadow.blur * n}px)`;
  pen.drawImage(cast, 0, 0, n, n);
  pen.filter = 'none';
  const foot = P.ground * n;
  const [whole, gone] = [shadow.whole * n, shadow.gone * n];
  pen.globalCompositeOperation = 'destination-in';
  for (const fade of [
    pen.createRadialGradient(n / 2, foot, whole, n / 2, foot, gone),
    pen.createLinearGradient(0, foot, 0, n),
  ]) {
    fade.addColorStop(0, '#000');
    fade.addColorStop(1, 'transparent');
    pen.fillStyle = fade;
    pen.fillRect(0, 0, n, n);
  }
  pen.globalCompositeOperation = 'source-over';
  pen.drawImage(model, 0, 0, n, n);

  const copies = P.smallPx.map((px) => {
    const copy = new OffscreenCanvas(px, px);
    const small = copy.getContext('2d');
    small.imageSmoothingQuality = 'high';
    small.drawImage(picture, 0, 0, px, px);
    return copy;
  });
  return Promise.all(
    [picture, ...copies].map(async (canvas) => {
      const blob = await canvas.convertToBlob({ type: 'image/webp', quality: P.quality });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      return btoa(String.fromCharCode(...bytes));
    }),
  );
}

/**
 * Draws the page's finished model into `file`, and its smaller copies into the folders beside it. `urls` are the addresses the page asked for: its
 * own copies of React Three Fiber and three.js, which hold the scene.
 */
export async function takePicture(page, urls, file) {
  const fiber = urls.find((u) => /\/@react-three_fiber\.js/.test(u));
  const three = urls.find((u) => /\/deps\/three\.js/.test(u));
  if (!fiber || !three) throw new Error('the page loaded no scene to draw from');
  const drawn = await page.evaluate(draw, [fiber, three, PICTURE]);
  const [whole, ...copies] = drawn.map((data) => Buffer.from(data, 'base64'));
  writeFileSync(file, whole);
  for (const [i, bytes] of copies.entries()) {
    const folder = join(dirname(file), String(PICTURE.smallPx[i]));
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, basename(file)), bytes);
  }
  return whole.length;
}
