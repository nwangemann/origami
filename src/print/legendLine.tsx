import { PRINT } from './numbers.ts';

/** A fold line of a legend, with a line's dashes. */
export const line = (dash: string) => (
  <svg viewBox="0 0 14 4" aria-hidden="true">
    <path
      d="M1 2H13"
      stroke={PRINT.mark}
      strokeWidth={PRINT.fold}
      strokeDasharray={dash}
      strokeLinecap="round"
    />
  </svg>
);
