// The lab's view of the solver's coarse mesh: while a solved phase is
// under the playhead, its edges are drawn where the played motion has them (blends applied,
// solver heights, resting on the slab; crease, boundary and diagonal in their own colors), over the paper.
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { BufferAttribute, BufferGeometry, Color, LineBasicMaterial } from 'three';
import { SHEET_METERS } from '../engine/constants.ts';
import { EDGE_BOUNDARY, EDGE_CREASE, type PbdMesh } from '../engine/motion/pbdMesh.ts';
import { playedCoarseAt } from '../engine/motion/prepared.ts';
import type { Model } from '../engine/types.ts';
import { MESH } from '../engine/mesh/constants.ts';
import { LAB_COLORS } from './numbers.ts';
import { solvedAt } from './solvePreview.ts';

export function SolverMesh({ model, playhead }: { model: Model; playhead: () => number }) {
  const geometry = useMemo(() => new BufferGeometry(), []);
  // Each solved phase has its own coarse mesh (its facets at that phase): the buffers follow the
  // mesh of the phase under the playhead.
  const held = useRef<{ mesh: PbdMesh | null; pose: Float64Array }>({
    mesh: null,
    pose: new Float64Array(0),
  });
  const material = useMemo(
    () => new LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true }),
    [],
  );
  useFrame(() => {
    const at = solvedAt(model, playhead());
    if (!at) {
      geometry.setDrawRange(0, 0);
      return;
    }
    const mesh = at.run.mesh;
    const nE = mesh.edgeRest.length;
    if (held.current.mesh !== mesh) {
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(nE * 6), 3));
      const colors = new Float32Array(nE * 6);
      const c = new Color();
      for (let e = 0; e < nE; e++) {
        const type = mesh.edgeType[e];
        c.set(
          type === EDGE_CREASE
            ? LAB_COLORS.solverCrease
            : type === EDGE_BOUNDARY
              ? LAB_COLORS.solverBoundary
              : LAB_COLORS.solverDiagonal,
        );
        colors.set([c.r, c.g, c.b, c.r, c.g, c.b], e * 6);
      }
      geometry.setAttribute('color', new BufferAttribute(colors, 3));
      held.current = { mesh, pose: new Float64Array(mesh.vertexCount * 3) };
    }
    const pose = held.current.pose;
    playedCoarseAt(at.run, at.t, pose);
    let low = Infinity;
    for (let v = 2; v < pose.length; v += 3) low = Math.min(low, pose[v]!);
    const attr = geometry.getAttribute('position') as BufferAttribute;
    const out = attr.array as Float32Array;
    const s = SHEET_METERS;
    const base = MESH.slabGapMeters;
    for (let e = 0; e < nE; e++) {
      for (let end = 0; end < 2; end++) {
        const v = mesh.edgeV[e * 2 + end]!;
        const o = e * 6 + end * 3;
        out[o] = pose[v * 3]! * s;
        out[o + 1] = base + (pose[v * 3 + 2]! - low) * s;
        out[o + 2] = -pose[v * 3 + 1]! * s;
      }
    }
    attr.needsUpdate = true;
    geometry.setDrawRange(0, nE * 2);
  });
  return (
    <lineSegments geometry={geometry} material={material} renderOrder={11} frustumCulled={false} />
  );
}
