import { PAPER_COLOR } from '../design/pages.ts';
import { kami, palette } from '../design/tokens.ts';
import { siteOf } from '../modelSites.ts';
import { choosePaperColor, PAPER_COLORS, usePaperColor } from '../state/paperColor.ts';
import { choosePattern, patternsOf, usePattern, type Pattern } from '../state/pattern.ts';

/** What each paper is called. */
const NAMES: Readonly<Record<Pattern, string>> = { waves: 'Waves', dots: 'Dots' };

/**
 * The color to fold from, as a row of papers with the one in use ringed. A model whose own color is
 * not among the papers offered shows it first, so the color on the stone is always in the row and
 * can be come back to. A paper chosen holds for every model.
 */
function ColorChoice({ id }: { id: string }) {
  const chosen = usePaperColor((s) => s.chosen);
  const meta = siteOf(id)?.meta;
  const own = meta ? (meta.colorFront === palette.washi ? meta.colorBack : meta.colorFront) : null;
  const ownOffered = PAPER_COLORS.find((color) => kami[color] === own) ?? null;
  return (
    <div role="radiogroup" className="chooser-paper chooser-color" aria-labelledby="chooser-color">
      <span id="chooser-color">Color</span>
      {own && !ownOffered ? (
        <label title={PAPER_COLOR.ownName}>
          <input
            type="radio"
            name="color"
            className="visually-hidden"
            aria-label={PAPER_COLOR.ownName}
            checked={chosen === null}
            onChange={() => choosePaperColor(null)}
          />
          <span className="chooser-swatch" style={{ background: own }} />
        </label>
      ) : null}
      {PAPER_COLORS.map((color) => (
        <label key={color} title={PAPER_COLOR.offered[color]}>
          <input
            type="radio"
            name="color"
            className="visually-hidden"
            aria-label={PAPER_COLOR.offered[color]}
            checked={chosen === color || (chosen === null && ownOffered === color)}
            onChange={() => choosePaperColor(color)}
          />
          <span className="chooser-swatch" style={{ background: kami[color] }} />
        </label>
      ))}
    </div>
  );
}

/**
 * The paper to fold a model from: its color, and plain or one of the patterns offered on it. A
 * model with no pattern shows the colors alone; the pattern chosen is kept for the models that
 * have it, and the color for every model.
 */
export function PaperChoice({ id }: { id: string }) {
  const chosen = usePattern((s) => s.chosen);
  const offered = patternsOf(id);
  if (offered.length === 0) return <ColorChoice id={id} />;
  const now = chosen && offered.includes(chosen) ? chosen : null;
  return (
    <>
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
      <ColorChoice id={id} />
    </>
  );
}
