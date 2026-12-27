import { choosePattern, patternsOf, usePattern, type Pattern } from '../state/pattern.ts';

/** What each paper is called. */
const NAMES: Readonly<Record<Pattern, string>> = { waves: 'Waves', dots: 'Dots' };

/**
 * The paper to fold a model from: plain, or one of the patterns offered on it. A model with none
 * shows no choice and is plain; the pattern chosen is kept for the models that have it.
 */
export function PaperChoice({ id }: { id: string }) {
  const chosen = usePattern((s) => s.chosen);
  const offered = patternsOf(id);
  if (offered.length === 0) return null;
  const now = chosen && offered.includes(chosen) ? chosen : null;
  return (
    <div role="radiogroup" className="chooser-paper" aria-labelledby="chooser-paper">
      <span id="chooser-paper">Paper</span>
      {[null, ...offered].map((pattern) => (
        <label key={pattern ?? 'plain'}>
          <input
            type="radio"
            name="paper"
            className="visually-hidden"
            checked={now === pattern}
            onChange={() => choosePattern(pattern)}
          />
          <span>{pattern ? NAMES[pattern] : 'Plain'}</span>
        </label>
      ))}
    </div>
  );
}
