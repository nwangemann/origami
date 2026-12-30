// The garden's rocks and the hedge beyond the gravel, built once on the CPU
// from seeded noise. Pure geometry: colors go into vertex attributes, so each is one draw call.
import { BufferAttribute, BufferGeometry, Color, IcosahedronGeometry, Vector3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HEDGE, ROCK, ROCKS } from './numbers.ts';
import { clamp01, fbm3, lerp, rng, smoothstep } from './noise.ts';

type RockPlace = (typeof ROCKS)[number];

/**
 * One rock: an icosahedron pushed out by fractal noise and cut by a few seeded planes (the flat
 * cleaved faces of real stone), then set so its ground section averages the place's footprint
 * radius and its top stands `height` above the gravel. The stone's color is a vertex
 * attribute, and so is how far a vertex is into the moss (`aMoss`): caps on the faces that look up,
 * and a fringe where the rock meets the gravel, lower on a small rock.
 */
function makeRock(place: RockPlace, ball: BufferGeometry): BufferGeometry {
  const geo = ball.clone();
  const pos = geo.getAttribute('position') as BufferAttribute;
  const rand = rng(place.seed);
  const planes: { n: Vector3; d: number }[] = [];
  for (let k = 0; k < ROCK.cuts; k++) {
    const y = lerp(ROCK.cutMinY, 1, rand());
    const a = rand() * Math.PI * 2;
    const s = Math.sqrt(1 - y * y);
    planes.push({
      n: new Vector3(s * Math.cos(a), y, s * Math.sin(a)),
      d: lerp(ROCK.cutDepth[0], ROCK.cutDepth[1], rand()),
    });
  }

  // Shape in unit space.
  const p = new Vector3();
  const f = ROCK.noiseFrequency;
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).normalize();
    let r =
      1 +
      ROCK.noiseAmplitude * fbm3(p.x * f, p.y * f, p.z * f, place.seed, ROCK.octaves, ROCK.gain);
    for (const pl of planes) {
      const dp = p.dot(pl.n);
      if (dp > 1e-3) r = Math.min(r, pl.d / dp);
    }
    p.multiplyScalar(r);
    p.x *= place.aspect;
    pos.setXYZ(i, p.x, p.y, p.z);
  }

  // Fit: the top at `height`, the section near the ground line averaging the footprint radius.
  let maxY = -Infinity;
  let ringSum = 0;
  let ringN = 0;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    maxY = Math.max(maxY, y);
    if (Math.abs(y - ROCK.groundAt) < ROCK.groundBand) {
      ringSum += Math.hypot(pos.getX(i), pos.getZ(i));
      ringN++;
    }
  }
  const ys = place.height / (maxY - ROCK.groundAt);
  const xs = place.radius / (ringSum / Math.max(ringN, 1));
  const yaw = (place.yawDeg * Math.PI) / 180;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * xs;
    const z = pos.getZ(i) * xs;
    pos.setXYZ(
      i,
      place.at[0] + x * cy - z * sy,
      (pos.getY(i) - ROCK.groundAt) * ys,
      place.at[1] + x * sy + z * cy,
    );
  }
  geo.computeVertexNormals();

  // Color: stone with a faint mottle; moss on the caps and at the foot, as how far into it the vertex
  // is (0 to 1), how deep its green is, and the footprint's scale for the shader's tufts.
  const nor = geo.getAttribute('normal') as BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const mossy = new Float32Array(pos.count * 3);
  const stone = new Color(ROCK.color);
  const c = new Color();
  const footHeight = Math.min(ROCK.footHeight, ROCK.footShare * place.height);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const mf = ROCK.mossNoiseFrequency;
    const patch = fbm3(x * mf, y * mf, z * mf, place.seed + 7, 3, 0.5);
    const cap = smoothstep(ROCK.capFrom, ROCK.capTo, nor.getY(i) + patch * ROCK.mossBreakup);
    const foot = 1 - smoothstep(0, footHeight, y - patch * footHeight);
    const w = clamp01(Math.max(cap, foot));
    const mottle = fbm3(
      x * ROCK.mottleFrequency,
      y * ROCK.mottleFrequency,
      z * ROCK.mottleFrequency,
      place.seed + 13,
      3,
      0.5,
    );
    c.copy(stone).multiplyScalar(1 + mottle * ROCK.mottle);
    colors.set([c.r, c.g, c.b], i * 3);
    mossy.set([w, clamp01(0.5 + patch), 1 / place.radius], i * 3);
  }
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  geo.setAttribute('aMoss', new BufferAttribute(mossy, 3));
  return geo;
}

/** The rocks on their `ROCKS` places, merged into one geometry (one draw call). */
function drawRocks(): BufferGeometry {
  // Every rock is pushed out of the same ball: weld it once.
  const ico = new IcosahedronGeometry(1, ROCK.detail);
  ico.deleteAttribute('normal');
  ico.deleteAttribute('uv');
  const ball = mergeVertices(ico);
  const parts = ROCKS.map((place) => makeRock(place, ball));
  const merged = mergeGeometries(parts);
  for (const g of [ico, ball, ...parts]) g.dispose();
  return merged;
}

/**
 * The hedge ring beyond the gravel: rows of low, lumpy shrub
 * silhouettes at `HEDGE.radius`, each a band whose height and bulge follow noise around the
 * circle, in its own green, lighter toward its crown, and a paler row far behind them. Faces look inward, toward the slab; the fog does the rest.
 */
function drawHedge(): BufferGeometry {
  const n = HEDGE.segments;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const col = new Color();
  HEDGE.rows.forEach((row, ri) => {
    const base = positions.length / 3;
    const R = HEDGE.radius + row.offset;
    const tint = new Color(row.color);
    // Profile, from the ground up to the crown and down the back: [radial, height] multipliers.
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      const cx = Math.cos(t);
      const sz = Math.sin(t);
      const lf = HEDGE.lumpFrequency;
      const lump = fbm3(cx * lf, sz * lf, ri * 17.3, HEDGE.seed + ri, 3, 0.55);
      const h = row.height * (1 + row.lump * lump);
      const bulge = HEDGE.bulge * (1 + row.lump * lump);
      const profile: [number, number][] = [
        [R, -HEDGE.sink],
        [R - bulge, h * HEDGE.bulgeAt],
        [R + HEDGE.crownBack, h],
        [R + HEDGE.depth, h * HEDGE.backAt],
      ];
      profile.forEach(([r, y], k) => {
        // Darker at the foot, lighter over the crown.
        col.copy(tint).multiplyScalar((1 + HEDGE.colorJitter * lump) * HEDGE.profileTone[k]!);
        positions.push(r * cx, y, r * sz);
        colors.push(col.r, col.g, col.b);
      });
    }
    const P = 4;
    for (let i = 0; i < n; i++) {
      const i1 = (i + 1) % n;
      for (let j = 0; j < P - 1; j++) {
        const a = base + i * P + j;
        const b = base + i1 * P + j;
        const cc = base + i1 * P + j + 1;
        const d = base + i * P + j + 1;
        indices.push(a, b, d, b, cc, d);
      }
    }
  });
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const kept = new Map<() => BufferGeometry, BufferGeometry>();

/**
 * What `make` draws, made on first use and kept for the page (React may ask several times before
 * the scene mounts, and again on each visit); every call returns a geometry of its own over the
 * same arrays, for the caller to dispose of.
 */
function once(make: () => BufferGeometry): BufferGeometry {
  let made = kept.get(make);
  if (!made) {
    made = make();
    kept.set(make, made);
  }
  const geo = new BufferGeometry();
  for (const [name, a] of Object.entries(made.attributes))
    geo.setAttribute(name, new BufferAttribute(a.array, a.itemSize));
  geo.setIndex(new BufferAttribute(made.index!.array, 1));
  return geo;
}

/** The rocks' geometry, for the caller to dispose of. */
export const makeRocksGeometry = (): BufferGeometry => once(drawRocks);
/** The hedge's geometry, for the caller to dispose of. */
export const makeHedgeGeometry = (): BufferGeometry => once(drawHedge);
