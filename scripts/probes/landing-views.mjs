// Where do the crane, the stone, the rocks and the tree lie on the landing? For each screen size, in
// pixels, from the camera's own numbers and no browser:
//   node scripts/probes/landing-views.mjs [--sizes=393x670,...]
// Three views: `high` (the first), `fold` (the crane folds; `turned` is where that view ends) and
// `end` (the crane at rest). `reach` is every point the paper passes through, whenever it does. Exits
// 1 when the paper at rest in `fold` or the finished crane in `end` is not whole on the screen, or
// when the paper, at rest or as it folds, comes under the top of the sheet of words
// (`sheetBandPx`: higher where it is one column; an upright phone has no sheet). In a one-column
// window under about 430 px high the paper cannot clear it. The rest is printed to compare before and
// after a change. Ten seconds.
import { compile } from '../../src/engine/compile.ts';
import { motionPoints, restPoints } from '../../src/engine/motion/framing.ts';
import { setSolveOnDemand } from '../../src/engine/motion/solve.ts';
import { catalog } from '../../src/models/index.ts';
import { ROCKS, SLAB, TREE } from '../../src/scene/garden/numbers.ts';
import { landingViews, screenSpan, sheetBandPx } from '../../src/scene/landingViews.ts';
import { CAMERA } from '../../src/scene/view.ts';

const SIZES =
  '393x670,375x553,402x714,390x844,360x740,568x320,667x375,750x292,800x360,812x375,844x390,520x480,600x700,768x1024,1280x800';
/** The rocks in the distance; the rest are the pebbles beside the stone. */
const FAR_ROCKS = 3;

/** The corners of an upright box round (x, z), from `y0` to `y1`. */
const box = (x, z, halfW, halfD, y0, y1) =>
  [-halfW, halfW].flatMap((a) =>
    [y0, y1].flatMap((y) => [-halfD, halfD].flatMap((b) => [x + a, y, z + b])),
  );

setSolveOnDemand(true);
const source = await catalog.find((c) => c.id === 'crane').load();
const model = compile(source.definition, source.meta);
const n = model.steps.length;
const rests = Array.from({ length: n + 1 }, (_, k) => restPoints(model, k));
const states = {
  points: Float64Array.from(rests.flatMap((p) => [...p.points])),
  min: [0, 1, 2].map((a) => Math.min(...rests.map((p) => p.min[a]))),
  max: [0, 1, 2].map((a) => Math.max(...rests.map((p) => p.max[a]))),
};
const finished = rests[n];
const reach = Float64Array.from(
  Array.from({ length: n }, (_, j) => [...motionPoints(model, j).points]).flat(),
);
const stone = box(0, 0, SLAB.width / 2, SLAB.depth / 2, -SLAB.height, 0);
const rocks = ROCKS.slice(0, FAR_ROCKS).map((r) =>
  box(r.at[0], r.at[1], r.radius * r.aspect, r.radius * r.aspect, 0, r.height),
);
const trunk = box(TREE.at[0], TREE.at[1], TREE.trunkRadius, TREE.trunkRadius, 0, TREE.trunkLength);

let bad = 0;
const sizes = process.argv.find((a) => a.startsWith('--sizes='))?.slice(8) ?? SIZES;
for (const size of sizes.split(',')) {
  const [w, h] = size.split('x').map(Number);
  const views = landingViews(states, finished, reach, CAMERA.fov, w / h, h);
  const turned = views.foldEnd;
  const sheetTop = views.tall > 0 ? h : h - sheetBandPx(w);
  const at = (points, pose, whole = false, paper = whole) => {
    const s = screenSpan(points, pose, CAMERA.fov, w / h);
    const cut = whole && (s.left < 0 || s.right > 1 || s.top < 0 || s.bottom > 1);
    const under = paper && s.bottom * h > sheetTop;
    if (cut || under) bad++;
    const [left, right] = [s.left * w, s.right * w].map(Math.round);
    const [top, bottom] = [s.top * h, s.bottom * h].map(Math.round);
    return `x ${left}..${right} (${right - left}) y ${top}..${bottom}${cut ? ' BAD: cut' : ''}${under ? ' BAD: under the sheet' : ''}`;
  };
  console.log(views.tall > 0 ? size : `${size}, the sheet from y ${sheetTop}`);
  console.log(`  high    stone ${at(stone, views.high)}`);
  console.log(
    `  fold    at rest ${at(states.points, views.fold, true)} | reach ${at(reach, views.fold, false, true)} | stone ${at(stone, views.fold)} | ${views.fold.distance.toFixed(3)} m`,
  );
  console.log(`  turned  reach ${at(reach, turned, false, true)}`);
  console.log(
    `  end     crane ${at(finished.points, views.end, true)} | stone ${at(stone, views.end)} | ${views.end.distance.toFixed(3)} m, ${views.end.azimuth.toFixed(0)}°`,
  );
  console.log(
    `          rocks ${rocks.map((r) => at(r, views.end)).join('; ')} | trunk ${at(trunk, views.end)}`,
  );
}
console.log(bad ? `\n${bad} BAD` : '\nthe paper is whole on every screen');
process.exitCode = bad ? 1 : 0;
