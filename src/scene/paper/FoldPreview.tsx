import { paperOf, usePaperWanted } from '../../state/paperColor.ts';
import { Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import type { Line2, LineSegments2 } from 'three-stdlib';
import { creasePhase, stepCreaseLines } from '../../engine/motion/creaseLines.ts';
import { stepPreview, type FoldPreviewShape } from '../../engine/motion/preview.ts';
import type { Model } from '../../engine/types.ts';
import { useGlimpse } from '../../state/glimpse.ts';
import { usePlayer } from '../../state/player.ts';
import { restsBeforeFolds } from '../../state/restSwitch.ts';
import { PREVIEW } from './numbers.ts';
import { Arrow } from './Arrow.tsx';
import { previewInk, type PreviewInk } from './previewInk.ts';
import { fadeQuickly, makeLook, readLook, standLines } from './previewState.ts';
import { standingLines, type StandingLine } from './standingLines.ts';

const look = makeLook();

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
 * for the point that travels farthest.
 */
export function FoldPreviews({ model, sheetMeters, baseMeters }: Props) {
  const chosenColor = usePaperWanted();
  const next = usePlayer((s) => (s.preview ? Math.floor(s.p + 1e-9) : s.standing));
  // No line lies on the finished model shown in the step's place.
  const step = useGlimpse((s) => s.shown) ? -1 : next;
  const harder = step >= 0 && creasePhase(model, step) !== null;
  useFrame((_, delta) => {
    if (restsBeforeFolds) standLines(step, delta * 1000);
    fadeQuickly(harder ? step : -1);
  });
  const lines = useMemo((): StandingLine[] => {
    if (step < 0) return [];
    if (harder) return stepCreaseLines(model, step, sheetMeters, baseMeters);
    if (restsBeforeFolds) return standingLines(model, step, sheetMeters, baseMeters);
    return stepPreview(model, step, sheetMeters, baseMeters).map((shape) => ({
      shape,
      arrow: true,
    }));
  }, [model, step, sheetMeters, baseMeters, harder]);
  const paper = paperOf(model.meta, chosenColor);
  // The lines that stand together share one ink, which reads on all the paper under them.
  const under = {
    front: lines.some((l) => l.shape.under.front),
    back: lines.some((l) => l.shape.under.back),
  };
  return (
    <>
      {lines.map(({ shape, arrow, line }, i) => {
        const ink = previewInk(
          restsBeforeFolds || harder ? under : shape.under,
          paper.front,
          paper.back,
          restsBeforeFolds ? PREVIEW.standingHaloBelow : PREVIEW.minContrast,
        );
        return (
          <group key={`${step}-${i}`}>
            {line === false ? null : <PreviewLine shape={shape} step={step} ink={ink} />}
            {arrow ? <Arrow shape={shape} unit={sheetMeters} step={step} ink={ink} /> : null}
          </group>
        );
      })}
    </>
  );
}
