import { paperOf, usePaperWanted } from '../../state/paperColor.ts';
import { Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Matrix4, type Group } from 'three';
import type { Line2, LineSegments2 } from 'three-stdlib';
import { creasePhase, stepCreaseLines } from '../../engine/motion/creaseLines.ts';
import { movesWhole, stepMoveArrows } from '../../engine/motion/moveArrows.ts';
import { stepPreview, type FoldPreviewShape } from '../../engine/motion/preview.ts';
import type { Model } from '../../engine/types.ts';
import { useGlimpse } from '../../state/glimpse.ts';
import { usePlayer } from '../../state/player.ts';
import { restsBeforeFolds } from '../../state/restSwitch.ts';
import { PREVIEW } from './numbers.ts';
import { PREVIEW_ARROW_START_MS } from '../../engine/previewConstants.ts';
import { Arrow } from './Arrow.tsx';
import { chooseArrows, makeFit, measureArrow } from './arrowFit.ts';
import { MoveArrow } from './MoveArrow.tsx';
import { previewInk, type PreviewInk } from './previewInk.ts';
import { fadeQuickly, makeLook, readLook, standLines } from './previewState.ts';
import { standingLines, type StandingLine } from './standingLines.ts';

const look = makeLook();
const toClip = new Matrix4();

/** Draws the first `reveal` of the dashes and sets the line's opacity. */
function showLine(
  line: Line2 | LineSegments2,
  count: number,
  reveal: number,
  opacity: number,
): void {
  line.geometry.instanceCount = Math.ceil(reveal * count);
  line.material.opacity = opacity * PREVIEW.opacity;
  line.visible = opacity > 0 && reveal > 0;
}

/** One fold line: dashes in its ink (over a washi halo when needed), drawn end to end, then faded. */
function PreviewLine({
  shape,
  step,
  ink,
}: {
  shape: FoldPreviewShape;
  step: number;
  ink: PreviewInk;
}) {
  const ref = useRef<Line2 | LineSegments2>(null);
  const haloRef = useRef<Line2 | LineSegments2>(null);
  const points = useMemo(() => {
    const pts: [number, number, number][] = [];
    for (let i = 0; i < shape.dashes.length; i += 3) {
      pts.push([shape.dashes[i]!, shape.dashes[i + 1]!, shape.dashes[i + 2]!]);
    }
    return pts;
  }, [shape]);
  useFrame(() => {
    readLook(step, look);
    if (ref.current) showLine(ref.current, points.length / 2, look.line, look.opacity);
    if (haloRef.current) showLine(haloRef.current, points.length / 2, look.line, look.opacity);
  });
  return (
    <>
      {ink.halo ? (
        <Line
          ref={haloRef}
          segments
          points={points}
          color={PREVIEW.halo}
          lineWidth={PREVIEW.lineWidthPx + PREVIEW.haloExtraPx}
          transparent
          depthWrite={false}
          toneMapped={false}
          renderOrder={1}
        />
      ) : null}
      <Line
        ref={ref}
        segments
        points={points}
        color={ink.color}
        lineWidth={PREVIEW.lineWidthPx}
        transparent
        depthWrite={false}
        toneMapped={false}
        renderOrder={2}
      />
    </>
  );
}

interface Props {
  model: Model;
  sheetMeters: number;
  baseMeters: number;
}

/**
 * The preview of the step about to play: the fold line, then the arrow, while the
 * playhead holds. Mounted only while the playhead's preview flag is set, or, with `?rest=1`,
 * while the paper rests before the step, with a line on every flap that it folds. A harder
 * fold (a squash, a reverse fold, a collapse, a petal fold) shows the creases it folds and an arrow
 * for the point that travels farthest. A turn on the table and the opening of the finished shape
 * show arrows the way their points go, measured each frame in the view (`arrowFit.ts`): which of
 * them are drawn is settled before the first begins to draw.
 */
export function FoldPreviews({ model, sheetMeters, baseMeters }: Props) {
  const chosenColor = usePaperWanted();
  const next = usePlayer((s) => (s.preview ? Math.floor(s.p + 1e-9) : s.standing));
  // No line lies on the finished model shown in the step's place.
  const step = useGlimpse((s) => s.shown) ? -1 : next;
  const harder = step >= 0 && creasePhase(model, step) !== null;
  const whole = step >= 0 && movesWhole(model, step);
  const lines = useMemo((): StandingLine[] => {
    if (step < 0) return [];
    if (harder) return stepCreaseLines(model, step, sheetMeters, baseMeters);
    if (whole) return stepMoveArrows(model, step, sheetMeters, baseMeters);
    if (restsBeforeFolds) return standingLines(model, step, sheetMeters, baseMeters);
    return stepPreview(model, step, sheetMeters, baseMeters).map((shape) => ({
      shape,
      arrow: true,
    }));
  }, [model, step, sheetMeters, baseMeters, harder, whole]);
  // Crease lines lie on the paper, so they leave before it has moved far from under them.
  const quick = harder || (whole && lines.some((l) => l.line));
  const group = useRef<Group>(null);
  const fits = useMemo(() => lines.map(makeFit), [lines]);
  useFrame(({ camera, size }, delta) => {
    if (restsBeforeFolds) standLines(step, delta * 1000);
    fadeQuickly(quick ? step : -1);
    if (!whole || !group.current) return;
    toClip
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(group.current.matrixWorld);
    const focal = camera.projectionMatrix.elements[5]!;
    lines.forEach(({ shape }, i) =>
      measureArrow(shape.arrow, toClip, focal, size.width, size.height, fits[i]!),
    );
    if (readLook(step, look).hold <= PREVIEW_ARROW_START_MS) chooseArrows(fits);
  });
  const paper = paperOf(model.meta, chosenColor);
  // The lines that stand together share one ink, which reads on all the paper under them.
  const under = {
    front: lines.some((l) => l.shape.under.front),
    back: lines.some((l) => l.shape.under.back),
  };
  return (
    <group ref={group}>
      {lines.map(({ shape, arrow, line }, i) => {
        const ink = previewInk(
          restsBeforeFolds || harder || whole ? under : shape.under,
          paper.front,
          paper.back,
          restsBeforeFolds ? PREVIEW.standingHaloBelow : PREVIEW.minContrast,
        );
        return (
          <group key={`${step}-${i}`}>
            {line === false ? null : <PreviewLine shape={shape} step={step} ink={ink} />}
            {!arrow ? null : whole ? (
              <MoveArrow shape={shape} step={step} ink={ink} fit={fits[i]!} />
            ) : (
              <Arrow shape={shape} unit={sheetMeters} step={step} ink={ink} />
            )}
          </group>
        );
      })}
    </group>
  );
}
