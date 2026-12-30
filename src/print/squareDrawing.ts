// How a sheet of printer paper becomes a square: four line drawings in the printed page's style, as
// SVG strings in millimeters. The sheet is white, its other side pale. Pure: no three, no DOM.
import { palette } from '../design/tokens.ts';
import type { Vec2 } from '../engine/types.ts';
import { arrow, bowed, foldLine, paleOf, type Pen } from './flatDrawing.ts';
import { PRINT } from './numbers.ts';

const { width: w, long, apart } = PRINT.square;
/** The sheet's length, and what is left of it under the square. */
const h = w * long;
const strip = h - w;

/** The sheet in the middle of its box, from its top left corner, y down. */
const pen: Pen = {
  P: ([x, y]) => [(PRINT.box[0] - w) / 2 + x, (PRINT.box[1] - h - apart) / 2 + y],
  note: () => {},
};
const at = (x: number, y: number): Vec2 => pen.P([x, y]);

const list = (points: Vec2[]): string =>
  points
    .map(([x, y]) =>
      at(x, y)
        .map((v) => v.toFixed(3))
        .join(),
    )
    .join(' ');

/** A piece of the sheet, one side or the other up. */
const piece = (points: Vec2[], back = false): string =>
  `<polygon points="${list(points)}" fill="${back ? paleOf(palette.ai) : PRINT.white}" stroke="${PRINT.ink}" stroke-width="${PRINT.edge}"/>`;

/** The corner folded down along the diagonal: its two loose edges lie on the left and at the foot. */
const flap = piece(
  [
    [0, 0],
    [w, w],
    [0, w],
  ],
  true,
);

const box = (parts: string[]): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${PRINT.box[0]}mm" height="${PRINT.box[1]}mm" viewBox="0 0 ${PRINT.box[0]} ${PRINT.box[1]}" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true">${parts.join('')}</svg>`;

/** The sheet with its fold line, the corner folded, the strip cut off, the square opened. */
export function drawSquare(): string[] {
  const folded = piece([
    [0, 0],
    [w, w],
    [w, h],
    [0, h],
  ]);
  return [
    box([
      piece([
        [0, 0],
        [w, 0],
        [w, h],
        [0, h],
      ]),
      ...foldLine(pen, at(0, 0), at(w, w), false),
      ...arrow(pen, bowed(at(w, 0), at(0, w), PRINT.bow)),
    ]),
    box([
      folded,
      flap,
      ...foldLine(pen, at(0, w), at(w, w), false),
      ...arrow(pen, bowed(at(w / 2, h), at(w / 2, w - strip), PRINT.bow), false, true),
    ]),
    box([
      flap,
      piece([
        [0, w + apart],
        [w, w + apart],
        [w, h + apart],
        [0, h + apart],
      ]),
    ]),
    box([
      piece([
        [0, 0],
        [w, 0],
        [w, w],
        [0, w],
      ]),
      `<polyline points="${list([
        [0, 0],
        [w, w],
      ])}" stroke="${PRINT.ink}" stroke-width="${PRINT.crease}"/>`,
    ]),
  ];
}
