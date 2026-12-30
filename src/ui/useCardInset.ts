import { useEffect, type RefObject } from 'react';
import { TUTORIAL } from '../design/pages.ts';
import { setCameraCorner, setCameraInset } from '../state/camera.ts';

/**
 * Tells the camera how much of the stage the interface covers, so the paper is framed in the
 * rest. A card across the bottom (a desktop, a phone's sheet) covers the bottom, and the way back
 * is a box in the top corner that the paper keeps out of: the camera gives the paper the full
 * height wherever its outline stays clear of the box, and the height under the box or the width
 * beside it where it would not. Where the card spans the whole width (a phone held upright) the
 * finished model stays under the box's whole row. A card in a column at the left (a phone held
 * sideways) covers that side; the way back then stands in the far top corner, and is a box to the
 * camera there too. Where the page runs under a notch or a home indicator, the paper keeps out of
 * those edges too. It measures again whenever the card changes size, as it does while Help opens.
 */
export function useCardInset(
  card: RefObject<HTMLElement | null>,
  stage: RefObject<HTMLElement | null>,
  topRow: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    const cardEl = card.current;
    const stageEl = stage.current;
    if (!cardEl || !stageEl) return;
    const measure = (): void => {
      const c = cardEl.getBoundingClientRect();
      const s = stageEl.getBoundingClientRect();
      const gap = TUTORIAL.insetGapPx;
      // The screen's safe areas, which the stylesheet writes on the stage as lengths.
      const style = getComputedStyle(stageEl);
      const safe = {
        top: parseFloat(style.scrollPaddingTop) || 0,
        right: parseFloat(style.scrollPaddingRight) || 0,
        bottom: parseFloat(style.scrollPaddingBottom) || 0,
        left: parseFloat(style.scrollPaddingLeft) || 0,
      };
      // A card centered on the stage is a band across the bottom; one off to the side is a column.
      const column = Math.abs(c.left + c.width / 2 - (s.left + s.width / 2)) > 1;
      if (column) {
        setCameraInset({ ...safe, left: Math.max(safe.left, c.right - s.left + gap) });
        // Beside a column the way back stands in the far top corner: a box there.
        const far = topRow.current?.getBoundingClientRect();
        if (far) setCameraCorner(s.right - far.left, far.bottom - s.top, gap, true);
        else setCameraCorner(0, 0, 0);
        return;
      }
      const sheet = c.width > s.width - 1;
      const row = topRow.current?.getBoundingClientRect();
      setCameraInset({
        left: safe.left,
        right: safe.right,
        top: safe.top,
        bottom: Math.max(safe.bottom, s.bottom - c.top + gap),
      });
      if (row) setCameraCorner(row.right - s.left, row.bottom - s.top, gap, false, sheet);
      else setCameraCorner(0, 0, 0);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(cardEl);
    ro.observe(stageEl);
    return () => ro.disconnect();
  }, [card, stage, topRow]);
}
