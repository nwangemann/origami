import { PRINT_WORDS } from '../design/pages.ts';
import { line } from './legendLine.tsx';
import { PRINT } from './numbers.ts';

/** What a crease pattern's two kinds of line mean. */
export const CreaseLegend = () => (
  <ul className="print-legend">
    <li>
      {line(PRINT.valleyDash)}
      {PRINT_WORDS.valley}
    </li>
    <li>
      {line(PRINT.mountainDash)}
      {PRINT_WORDS.mountain}
    </li>
  </ul>
);
