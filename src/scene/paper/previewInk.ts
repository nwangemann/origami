// The preview's ink: shu where it reads against every paper color under
// the line and arrow, else sumi; a washi halo goes under whichever ink still falls short.
import { contrast } from '../../design/contrast.ts';
import type { FoldPreviewShape } from '../../engine/motion/preview.ts';
import { PREVIEW } from './numbers.ts';

export interface PreviewInk {
  color: string;
  halo: boolean;
}

export function previewInk(
  under: FoldPreviewShape['under'],
  front: string,
  back: string,
  haloBelow: number,
): PreviewInk {
  const papers: string[] = [];
  if (under.front) papers.push(front);
  if (under.back) papers.push(back);
  const reads = (ink: string, least: number): boolean =>
    papers.every((p) => contrast(ink, p) >= least);
  if (reads(PREVIEW.color, PREVIEW.minContrast)) return { color: PREVIEW.color, halo: false };
  return { color: PREVIEW.fallback, halo: !reads(PREVIEW.fallback, haloBelow) };
}
