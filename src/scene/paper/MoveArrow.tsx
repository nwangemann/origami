import { Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  CatmullRomCurve3,
  GreaterStencilFunc,
  MeshBasicMaterial,
  ReplaceStencilOp,
  Vector3,
  type Mesh,
} from 'three';
import type { Line2, LineSegments2 } from 'three-stdlib';
import { arrowDrawn, type FoldPreviewShape } from '../../engine/motion/preview.ts';
import type { ArrowFit } from './arrowFit.ts';
import { makeHead, placeHead, type HeadPath } from './arrowHead.ts';
import { PREVIEW } from './numbers.ts';
import type { PreviewInk } from './previewInk.ts';
import { makeLook, readLook } from './previewState.ts';

interface Props {
  shape: FoldPreviewShape;
  /** The step the arrow belongs to, to read its progress. */
  step: number;
  ink: PreviewInk;
  /** The arrow in the view of the moment, written once a frame by `FoldPreviews`. */
  fit: ArrowFit;
}

const look = makeLook();
const eye = new Vector3();
const VIEW = PREVIEW.view;

/** A see-through layer that colors each pixel once (as `Arrow.tsx`): halo 1, ink 2. */
const once = (order: number) =>
  ({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    stencilWrite: true,
    stencilRef: order,
    stencilFunc: GreaterStencilFunc,
    stencilZPass: ReplaceStencilOp,
  }) as const;

/**
 * The arrow of a turn on the table or of an opening. Its shaft is a line as wide in pixels as
 * every such arrow's, and its head is scaled each frame to one size on the screen (`arrowFit.ts`),
 * so the arrows weigh the same in every model and view; it draws only as far as the picture goes.
 */
export function MoveArrow({ shape, step, ink, fit }: Props) {
  const parts = useMemo(() => {
    const points: [number, number, number][] = [];
    for (let i = 0; i < shape.arrow.length; i += 3)
      points.push([shape.arrow[i]!, shape.arrow[i + 1]!, shape.arrow[i + 2]!]);
    const curve = new CatmullRomCurve3(
      points.map((p) => new Vector3(...p)),
      false,
      'centripetal',
    );
    const path: HeadPath = { curve, drawn: (ms) => arrowDrawn(shape.kind, ms) * fit.cut };
    // The head in its own units, one long: each frame scales it to its length on the screen.
    const size = {
      length: 1,
      radius: VIEW.headRadiusPx / VIEW.headLengthPx,
      shaft: VIEW.shaftPx / VIEW.headLengthPx,
    };
    return {
      points,
      path,
      total: curve.getLength(),
      head: makeHead(shape.head, size, 0),
      haloHead: makeHead(shape.head, size, VIEW.haloPx / VIEW.headLengthPx),
      material: new MeshBasicMaterial({ color: ink.color, ...once(2) }),
      haloMaterial: new MeshBasicMaterial({ color: PREVIEW.halo, ...once(1) }),
    };
  }, [shape, ink.color, fit]);
  useEffect(
    () => () => {
      parts.head.dispose();
      parts.haloHead.dispose();
      parts.material.dispose();
      parts.haloMaterial.dispose();
    },
    [parts],
  );
  const shaftRef = useRef<Line2 | LineSegments2>(null);
  const headRef = useRef<Mesh>(null);
  const haloShaftRef = useRef<Line2 | LineSegments2>(null);
  const haloHeadRef = useRef<Mesh>(null);
  useFrame(({ camera }) => {
    readLook(step, look);
    const opacity = fit.show ? look.opacity * PREVIEW.opacity : 0;
    const length = VIEW.headLengthPx / fit.scale;
    const at = parts.path.drawn(look.hold) * parts.total;
    const seen = opacity > 0 && at > 0;
    // Rounded up, so the shaft always reaches the head's base.
    const pieces = Math.ceil((Math.max(0, at - length) / parts.total) * (parts.points.length - 1));
    camera.getWorldPosition(eye);
    headRef.current?.parent?.worldToLocal(eye);
    for (const [shaft, head, material] of [
      [shaftRef.current, headRef.current, parts.material],
      [haloShaftRef.current, haloHeadRef.current, parts.haloMaterial],
    ] as const) {
      if (shaft) {
        shaft.geometry.instanceCount = pieces;
        shaft.material.opacity = opacity;
        shaft.visible = seen && pieces > 0;
      }
      if (!head) continue;
      material.opacity = opacity;
      head.visible = seen;
      if (!seen) continue;
      placeHead(head, parts.path, look.hold, length, eye);
      head.scale.multiplyScalar(length);
    }
  });
  return (
    <>
      {ink.halo ? (
        <>
          <Line
            ref={haloShaftRef}
            points={parts.points}
            color={PREVIEW.halo}
            lineWidth={(VIEW.shaftPx + VIEW.haloPx) * 2}
            {...once(1)}
            renderOrder={3}
            opacity={0}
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
      <Line
        ref={shaftRef}
        points={parts.points}
        color={ink.color}
        lineWidth={VIEW.shaftPx * 2}
        {...once(2)}
        renderOrder={4}
        opacity={0}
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
