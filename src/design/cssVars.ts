// The design tokens as CSS custom properties on `:root`, so stylesheets read the same numbers
// the scene does. A build writes them into the page (scripts/page-shell.ts); on
// the development server src/main.tsx sets them.
import {
  CHOOSER,
  FLOURISH,
  LANDING,
  KEEPSAKE,
  LATTICE,
  LOCKUP,
  MARK,
  PASSAGE,
  SCROLL,
  SITE_MARK,
  TIER_PROBE,
  TUTORIAL,
  WAIT,
} from './pages.ts';
import { ground, motion, palette, shape, space, type } from './tokens.ts';
import markShape from './mark.json' with { type: 'json' };

/**
 * A text size: the token's px at the usual 16 px default, larger or smaller with the visitor's own
 * default font size, and never over the cap of the screen it is on (`--type-cap`, chosen in
 * src/index.css from `type.growCap`).
 */
const grows = (px: number): string => `min(${px / type.rootPx}rem, ${px}px * var(--type-cap))`;
/** Room that holds text: it grows as the text does and is never under the token's px. */
const room = (px: number): string => `max(${px}px, ${grows(px)})`;
/** The width a row of controls asks for: its fixed part, and its words. */
const rowAsks = ({ px, em }: { px: number; em: number }): string =>
  `calc(${px}px + ${em} * var(--text-size))`;

/** `--washi`, `--stone-light`, … for the palette; sizes as lengths. */
export function tokenVars(): Record<string, string> {
  const vars: Record<string, string> = {
    '--font': type.family,
    '--ground-stone': ground.stone,
    '--type-cap-wide': String(type.growCap.wide),
    '--type-cap-phone': String(type.growCap.phone),
    '--type-cap-short': String(type.growCap.short),
    '--type-cap-shortest': String(type.growCap.shortest),
    '--instruction-measure': `${+(type.instructionMaxCh * type.zeroWidthEm).toFixed(4)}em`,
    '--label-track': `${type.labelTrackEm}em`,
    '--main-track': `${type.mainTrackEm}em`,
    '--title-track': `${type.titleTrackEm}em`,
    '--name-track': `${type.nameTrackEm}em`,
    '--name-mist': `${MARK.headingMist * 100}%`,
    '--keepsake-side': `${KEEPSAKE.sidePx}px`,
    '--keepsake-line': `${KEEPSAKE.linePx}px`,
    '--keepsake-edge': `${KEEPSAKE.edgePx}px`,
    '--keepsake-crease': `${KEEPSAKE.creasePx}px`,
    '--mark-crease-held': `${SITE_MARK.creaseHeldPx}px`,
    '--mark-edge-held': `${SITE_MARK.edgeHeldPx}px`,
    '--landing-mark': `${SITE_MARK.landing.sheetPx}px`,
    '--landing-mark-narrow': `${SITE_MARK.landing.narrowPx}px`,
    '--landing-mark-column': `${SITE_MARK.landing.columnPx}px`,
    '--landing-mark-scroll': `${SITE_MARK.landing.scrollPx}px`,
    '--lattice-tile': `${2 * LATTICE.sheetPx}px`,
    '--mark-sheet-inset': String(markShape.sheet.at / markShape.box),
    '--lockup-room-share': String((LOCKUP.roomShare * markShape.sheet.side) / markShape.box),
    '--name-capitals': `${type.nameInkEm.capitals}em`,
    '--name-ink-left': `${type.nameInkEm.left}em`,
    '--name-ink-right': `${type.nameInkEm.right}em`,
    '--ink-top': `${MARK.inkTopVh}vh`,
    '--ink-left': `${MARK.inkLeftVw}vw`,
    '--ink-height': `min(${MARK.inkHeightVh}vh, ${MARK.inkRoom[0]}vh - ${MARK.inkRoom[1]}px)`,
    '--ink-aspect': String(MARK.inkAspect),
    '--ink-opacity': String(MARK.inkOpacity),
    '--ink-leave': `${MARK.inkLeaveMs}ms`,
    '--ink-hold': `${LANDING.descentHoldMs}ms`,
    '--glow': type.glowBlurPx.map((px) => `0 0 ${px}px var(--washi)`).join(', '),
    '--press': `${motion.pressMs}ms`,
    '--change': `${motion.changeMs}ms`,
    '--arrive': `${motion.arriveMs}ms`,
    '--ease': motion.ease,
    '--press-scale': String(motion.pressScale),
    '--knob-scale': String(motion.knobScale),
    '--surface-radius': `${shape.surfaceRadiusPx}px`,
    '--main': room(shape.mainPx),
    '--line': `${shape.linePx}px`,
    '--knob': `${shape.knobPx}px`,
    '--stroke': `${shape.strokePx}px`,
    '--sign-miter': String(shape.signMiter),
    '--hair': `${shape.hairPx}px`,
    '--ring': `${shape.ringPx}px`,
    '--soft-share': `${shape.softShare * 100}%`,
    '--soft-pressed-share': `${shape.softPressedShare * 100}%`,
    '--mist-share': `${shape.mistShare * 100}%`,
    '--disabled-opacity': String(shape.disabledOpacity),
    '--step-back-opacity': String(shape.stepBackOpacity),
    '--card-max-width': room(TUTORIAL.cardMaxWidthPx),
    '--card-opacity': `${TUTORIAL.cardOpacity * 100}%`,
    '--card-blur': `${TUTORIAL.cardBlurPx}px`,
    '--edge-gap': `${TUTORIAL.edgeGapPx}px`,
    '--hit': room(TUTORIAL.hitPx),
    '--words-lines': String(TUTORIAL.wordsLines),
    '--paper-now-width': room(TUTORIAL.paperNowWidthPx),
    '--helper-pad-narrow': `${TUTORIAL.helperPadNarrowPx}px`,
    '--begin-min': room(LANDING.beginMinPx),
    '--finish-rise': `${FLOURISH.cardRisePx}px`,
    '--finish-rise-ms': `${FLOURISH.cardRiseMs}ms`,
    '--stage-show-fade': `${TIER_PROBE.showFadeMs}ms`,
    '--wait-sign-delay': `${WAIT.signDelayMs}ms`,
    '--wait-sign-fade': `${WAIT.signFadeMs}ms`,
    '--wait-sign-out': `${WAIT.signOutMs}ms`,
    '--passage-words-out': `${PASSAGE.wordsOutMs}ms`,
    '--passage-name-at': `${PASSAGE.nameOutAtMs}ms`,
    '--passage-name-out': `${PASSAGE.nameOutMs}ms`,
    '--passage-card-at': `${PASSAGE.cardAtMs}ms`,
    '--passage-card': `${PASSAGE.cardMs}ms`,
    '--passage-card-rise': `${PASSAGE.cardRisePx}px`,
    '--mist-out': `${PASSAGE.mistOutMs}ms`,
    '--mist-in': `${PASSAGE.mistInMs}ms`,
    '--landing-title-fade': `${LANDING.titleFadeMs}ms`,
    '--landing-scene-fade': `${LANDING.sceneFadeMs}ms`,
    '--landing-begin-delay': `${LANDING.beginDelayMs}ms`,
    '--landing-begin-fade': `${LANDING.beginFadeMs}ms`,
    '--about-height': `${CHOOSER.aboutHeightShare * 100}dvh`,
    '--about-side': `${CHOOSER.aboutSideShare * 100}%`,
    '--scroll-column': room(SCROLL.columnPx),
    // One row as `scrollListPx` has it, for the page's own height.
    '--scroll-row': `clamp(${SCROLL.rowMinPx}px, ${+((SCROLL.listFrac * 100) / SCROLL.listRows).toFixed(4)}dvh, ${LANDING.modelRowPx}px)`,
    '--scroll-list': `calc(${SCROLL.listRows} * var(--scroll-row))`,
    '--scroll-gap': `${SCROLL.blockGapPx}px`,
    '--scroll-mist': `${SCROLL.mistPx}px`,
    '--scroll-mist-share': `${SCROLL.mistShare * 100}%`,
    '--row-asks-bare': rowAsks(TUTORIAL.rowAsks.bare),
    '--row-asks-help': rowAsks(TUTORIAL.rowAsks.help),
    '--note-words-min': `${TUTORIAL.noteWordsMinEm}em`,
    '--landscape-card-width': `${TUTORIAL.landscapeCardWidthFrac * 100}vw`,
    '--finished-words-max': `${TUTORIAL.finishedWordsMaxFrac * 100}svh`,
  };
  for (const [name, { px, lead }] of Object.entries(type.scale)) {
    vars[`--${name}-size`] = grows(px);
    vars[`--${name}-lead`] = grows(lead);
  }
  for (const [name, px] of Object.entries(space)) vars[`--${name}`] = `${px}px`;
  for (const [name, value] of Object.entries(palette)) {
    vars[`--${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`] = value;
  }
  return vars;
}
