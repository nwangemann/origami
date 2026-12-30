import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  CatmullRomCurve3,
  GreaterStencilFunc,
  MeshBasicMaterial,
  ReplaceStencilOp,
  TubeGeometry,
  Vector3,
  type Mesh,
  type ShapeGeometry,
} from 'three';
import {
  PREVIEW_ARROW_RADIUS,
  PREVIEW_HEAD_LENGTH,
  PREVIEW_HEAD_RADIUS,
} from '../../engine/previewConstants.ts';
import { arrowDrawn, type FoldPreviewShape } from '../../engine/motion/preview.ts';
import { PREVIEW } from './numbers.ts';
import { makeHead, placeHead, type HeadPath, type HeadSize } from './arrowHead.ts';
import type { PreviewInk } from './previewInk.ts';
import { makeLook, readLook } from './previewState.ts';

interface Props {
  shape: FoldPreviewShape;
  /** Sheet short side in meters: paper units to meters. */
  unit: number;
  /** The step the arrow belongs to, to read its progress. */
  step: number;
  ink: PreviewInk;
}

/** What the arrow is made of, built once per shape. */
interface Parts {
  path: HeadPath;
  tube: TubeGeometry;
  head: ShapeGeometry;
  material: MeshBasicMaterial;
  /** The washi halo: a wider tube and head under the ink, wider by the same amount all round. */
  haloTube: TubeGeometry;
  haloHead: ShapeGeometry;
  haloMaterial: MeshBasicMaterial;
  headLength: number;
  indexPerSegment: number;
  segments: number;
}

/**
 * A see-through layer that colors each pixel once, however its shaft and head overlap: where one
 * is drawn over another, the see-through colors would otherwise add up to a patch. The halo is
 * layer 1 and the ink layer 2, so the ink still lies over the halo.
 */
function layer(color: string, order: number): MeshBasicMaterial {
  return new MeshBasicMaterial({
    color,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    stencilWrite: true,
    stencilRef: order,
    stencilFunc: GreaterStencilFunc,
    stencilZPass: ReplaceStencilOp,
  });
}

function makeParts(shape: FoldPreviewShape, unit: number, color: string): Parts {
  const pts: Vector3[] = [];
  for (let i = 0; i < shape.arrow.length; i += 3) {
    pts.push(new Vector3(shape.arrow[i], shape.arrow[i + 1], shape.arrow[i + 2]));
  }
  const curve = new CatmullRomCurve3(pts, false, 'centripetal');
  const size: HeadSize = {
    length: PREVIEW_HEAD_LENGTH * unit,
    radius: PREVIEW_HEAD_RADIUS * unit,
    shaft: PREVIEW_ARROW_RADIUS * unit,
  };
  const segments = shape.kind === 'turnOver' ? PREVIEW.loopSegments : PREVIEW.tubularSegments;
  const tubeOf = (scale: number): TubeGeometry =>
    new TubeGeometry(curve, segments, size.shaft * scale, PREVIEW.radialSegments, false);
  return {
    path: { curve, drawn: (ms) => arrowDrawn(shape.kind, ms) },
    tube: tubeOf(1),
    head: makeHead(shape.head, size, 0),
    material: layer(color, 2),
    haloTube: tubeOf(PREVIEW.haloTubeScale),
    haloHead: makeHead(shape.head, size, size.shaft * (PREVIEW.haloTubeScale - 1)),
    haloMaterial: layer(PREVIEW.halo, 1),
    headLength: size.length,
    indexPerSegment: PREVIEW.radialSegments * 6,
    segments,
  };
}

const look = makeLook();
const eye = new Vector3();

/** Draws the arrow as it is `ms` into the hold: the head at its end, the shaft as far as the head. */
function show(
  tube: Mesh,
  head: Mesh,
  geometry: TubeGeometry,
  material: MeshBasicMaterial,
  parts: Parts,
  ms: number,
  opacity: number,
): void {
  const total = parts.path.curve.getLength();
  const at = parts.path.drawn(ms) * total;
  // Rounded up, so the shaft always reaches the head's base.
  const drawn = Math.ceil((Math.max(0, at - parts.headLength) / total) * parts.segments);
  geometry.setDrawRange(0, drawn * parts.indexPerSegment);
  material.opacity = opacity * PREVIEW.opacity;
  tube.visible = drawn > 0 && opacity > 0;
  head.visible = at > 0 && opacity > 0;
  if (head.visible) placeHead(head, parts.path, ms, parts.headLength, eye);
}

/**
 * The preview arrow, over the fold line: a tube along the path that draws behind its head (for a
 * mountain fold, half a head).
 */
export function Arrow({ shape, unit, step, ink }: Props) {
  const parts = useMemo(() => makeParts(shape, unit, ink.color), [shape, unit, ink.color]);
  useEffect(
    () => () => {
      parts.tube.dispose();
      parts.head.dispose();
      parts.material.dispose();
      parts.haloTube.dispose();
      parts.haloHead.dispose();
      parts.haloMaterial.dispose();
    },
    [parts],
  );
  const tubeRef = useRef<Mesh>(null);
  const headRef = useRef<Mesh>(null);
  const haloTubeRef = useRef<Mesh>(null);
  const haloHeadRef = useRef<Mesh>(null);
  useFrame(({ camera }) => {
    readLook(step, look);
    camera.getWorldPosition(eye);
    headRef.current?.parent?.worldToLocal(eye);
    if (tubeRef.current && headRef.current) {
      show(
        tubeRef.current,
        headRef.current,
        parts.tube,
        parts.material,
        parts,
        look.hold,
        look.opacity,
      );
    }
    if (haloTubeRef.current && haloHeadRef.current) {
      show(
        haloTubeRef.current,
        haloHeadRef.current,
        parts.haloTube,
        parts.haloMaterial,
        parts,
        look.hold,
        look.opacity,
      );
    }
  });
  return (
    <>
      {ink.halo ? (
        <>
          <mesh
            ref={haloTubeRef}
            geometry={parts.haloTube}
            material={parts.haloMaterial}
            renderOrder={3}
            visible={false}
          />
          <mesh
            ref={haloHeadRef}
            geometry={parts.haloHead}
            material={parts.haloMaterial}
            renderOrder={3}
            visible={false}
          />
        </>
      ) : null}
      <mesh
        ref={tubeRef}
        geometry={parts.tube}
        material={parts.material}
        renderOrder={4}
        visible={false}
      />
      <mesh
        ref={headRef}
        geometry={parts.head}
        material={parts.material}
        renderOrder={4}
        visible={false}
      />
    </>
  );
}
