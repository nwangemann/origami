// The lab's overlays on the drawn paper: its creases and raw edges as line
// segments, facet-id labels and the hinge axis. Colors of the paper itself are written by
// `debugView.ts`.
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { BufferAttribute, BufferGeometry, type Group, LineBasicMaterial } from 'three';
import { TH } from '../engine/constants.ts';
import { reflectionAxis } from '../engine/motion/classify.ts';
import { focusAt, type Focus } from '../engine/motion/focus.ts';
import { levelsOf } from '../engine/motion/levels.ts';
import type { Line, Model, Phase } from '../engine/types.ts';
import { LAB, LAB_COLORS } from './numbers.ts';
import { PAPER } from '../scene/paper/numbers.ts';
import type { PaperMeshData } from '../engine/mesh/buildMesh.ts';
import { makeLineMaterial } from '../scene/paper/paperMaterial.ts';
import type { DrawnPaper } from '../scene/paper/PaperMesh.tsx';
import { makePainter, paintDebug, type DebugView } from './debugView.ts';

interface Props extends DrawnPaper {
  view: DebugView;
}

/** Moves a label's group to the mean of a few of its facet's vertices. */
function placeAt(g: Group, mesh: PaperMeshData, slot: number): void {
  const v0 = mesh.vertexStart[slot]!;
  const count = mesh.vertexCount[slot]!;
  const stride = Math.max(1, Math.floor(count / LAB.idSamples));
  let x = 0;
  let y = 0;
  let z = 0;
  let n = 0;
  for (let v = 0; v < count; v += stride) {
    const o = (v0 + v) * 3;
    x += mesh.positions[o]!;
    y += mesh.positions[o + 1]!;
    z += mesh.positions[o + 2]!;
    n++;
  }
  g.position.set(x / n, y / n, z / n);
}

function FacetIds({ mesh }: Pick<Props, 'mesh'>) {
  const groups = useRef<(Group | null)[]>([]);
  useFrame(() => {
    mesh.facets.forEach((_, slot) => {
      const g = groups.current[slot];
      if (g) placeAt(g, mesh, slot);
    });
  });
  return mesh.facets.map((id, slot) => (
    <group
      key={id}
      ref={(g) => {
        groups.current[slot] = g;
      }}
    >
      <Html center zIndexRange={[2, 0]} className="lab-facet-id" pointerEvents="none">
        {id}
      </Html>
    </group>
  ));
}

/** The lines of a phase's hinge axes, or of its turn-over axis, in plane space. */
function axesOf(phase: Phase): Line[] {
  const tr = phase.transition;
  if (tr.kind === 'hinge') return [tr.group.line];
  if (tr.kind === 'hinges') return tr.groups.map((g) => g.line);
  if (tr.kind === 'global' && tr.motion === 'turnOver') {
    const axis = reflectionAxis(tr.move);
    return axis ? [axis] : [];
  }
  return [];
}

/** Writes the axes into the line geometry (plane (x, y) at height h → world (x·s, base + h·s, −y·s)). */
function fillAxes(geometry: BufferGeometry, phase: Phase, model: Model, mesh: PaperMeshData): void {
  const attr = geometry.getAttribute('position') as BufferAttribute;
  const out = attr.array as Float32Array;
  const levels = levelsOf(model, phase.from);
  let top = 0;
  for (const l of levels.values()) top = Math.max(top, l);
  const s = mesh.sheetMeters;
  const y = mesh.baseMeters + (top + 1) * TH * s;
  const lines = axesOf(phase).slice(0, LAB.hingeMaxSegments);
  lines.forEach((line, k) => {
    for (let e = 0; e < 2; e++) {
      const t = (e === 0 ? -1 : 1) * LAB.hingeHalfLength;
      out[k * 6 + e * 3] = (line.p[0] + line.d[0] * t) * s;
      out[k * 6 + e * 3 + 1] = y;
      out[k * 6 + e * 3 + 2] = -(line.p[1] + line.d[1] * t) * s;
    }
  });
  attr.needsUpdate = true;
  geometry.setDrawRange(0, lines.length * 2);
  geometry.computeBoundingSphere();
}

function HingeAxes({ model, mesh, playhead }: Pick<Props, 'model' | 'mesh' | 'playhead'>) {
  const geometry = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(LAB.hingeMaxSegments * 6), 3));
    g.setDrawRange(0, 0);
    return g;
  }, []);
  const material = useMemo(
    () => new LineBasicMaterial({ color: LAB_COLORS.hinge, depthTest: false, transparent: true }),
    [],
  );
  const shown = useRef<Phase | null>(null);
  const focus = useRef<Focus>({} as Focus);
  useFrame(() => {
    const f = focusAt(model, playhead(), focus.current);
    if (!f || shown.current === f.phaseRef) return;
    shown.current = f.phaseRef;
    fillAxes(geometry, f.phaseRef, model, mesh);
  });
  return (
    <lineSegments geometry={geometry} material={material} renderOrder={10} frustumCulled={false} />
  );
}

/** The lab's overlays, for `PaperMesh`'s `renderOverlay`: `view` says which are on. */
export function PaperDebug({ model, mesh, geoms, material, playhead, view }: Props) {
  const creaseMaterial = useMemo(() => makeLineMaterial(PAPER.creaseOpacity), []);
  const edgeMaterial = useMemo(() => makeLineMaterial(PAPER.rawEdgeOpacity), []);
  const painter = useMemo(
    () => makePainter(mesh, geoms, material, creaseMaterial),
    [mesh, geoms, material, creaseMaterial],
  );
  useFrame(() => paintDebug(painter, model, view, playhead()), -1);
  return (
    <>
      <lineSegments geometry={geoms.creases} material={creaseMaterial} />
      <lineSegments geometry={geoms.edges} material={edgeMaterial} />
      {view.ids ? <FacetIds mesh={mesh} /> : null}
      {view.hinge ? <HingeAxes model={model} mesh={mesh} playhead={playhead} /> : null}
    </>
  );
}
