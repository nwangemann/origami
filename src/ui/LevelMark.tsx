import { careOf } from './chooserWords.ts';
import { LEVELS, type Entry } from './menu.ts';

/**
 * A model's level as one small round mark: empty for a simple one, half full for one that takes
 * some care, full for a patient one. Drawn, since the typeface has no such signs, in the text's
 * color, so forced colors keep it. A screen reader has the word from the model's button.
 */
export function LevelMark({ level }: { level: Entry['level'] }) {
  return (
    <svg className="menu-level" viewBox="0 0 10 10" aria-hidden="true">
      {level === 2 ? <path d="M5 1a4 4 0 0 0 0 8z" fill="currentColor" stroke="none" /> : null}
      <circle cx="5" cy="5" r="4" fill={level === 3 ? 'currentColor' : 'none'} />
    </svg>
  );
}

/** What the marks mean, for the levels the menu has. */
export function LevelKey() {
  return (
    <p className="menu-key" aria-hidden="true">
      {LEVELS.map((level) => (
        <span key={level}>
          <LevelMark level={level} />
          {careOf(level)}
        </span>
      ))}
    </p>
  );
}
