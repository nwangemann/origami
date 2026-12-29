// The words' part of a passage (`src/state/passage.ts`). The page changes in the tap's own commit,
// so the list would be gone at once: copies of the list and the title stay over the new page for a
// moment instead. The other rows and the list's ground go first; the chosen name stays until the
// card has begun to come, so that words are always in sight (src/index.css, `.passage-ghost`).
import { PASSAGE } from '../design/pages.ts';

function ghostOf(el: Element, chosen: Element | null): HTMLElement {
  const at = el.getBoundingClientRect();
  const ghost = el.cloneNode(true) as HTMLElement;
  // The chosen row is found by its place: the copy has no ids, and is not there for a reader.
  if (chosen) {
    const rows = [...el.querySelectorAll('li')];
    const i = rows.findIndex((row) => row.contains(chosen));
    ghost.querySelectorAll('li')[i]?.setAttribute('data-chosen', '');
  }
  // What the page's own rules hide (the line under the title while the list is open) is not copied.
  const was = [...el.querySelectorAll('*')];
  const now = [...ghost.querySelectorAll('*')];
  was.forEach((part, j) => {
    const { display, visibility } = getComputedStyle(part);
    const copy = now[j];
    if (copy instanceof HTMLElement && (display === 'none' || visibility === 'hidden')) {
      copy.style.visibility = 'hidden';
    }
  });
  for (const named of [ghost, ...ghost.querySelectorAll('[id]')]) named.removeAttribute('id');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  ghost.classList.add('passage-ghost');
  Object.assign(ghost.style, {
    left: `${at.left}px`,
    top: `${at.top}px`,
    width: `${at.width}px`,
    height: `${at.height}px`,
    boxSizing: 'border-box',
  });
  return ghost;
}

/**
 * The parts that are to be copied: a part with no box of its own in this layout (`display:
 * contents`) has no place a copy could keep, and one inside another goes with it.
 */
function standing(parts: Iterable<Element>): Element[] {
  const kept: Element[] = [];
  for (const el of parts) {
    if (getComputedStyle(el).display === 'contents') continue;
    if (!kept.some((whole) => whole.contains(el))) kept.push(el);
  }
  return kept;
}

let shown: HTMLElement[] = [];

/** On the page's root once a passage was hurried: the words change hands at once (src/index.css). */
const HURRIED_CLASS = 'is-hurried';

/** How far the card had come when the passage was hurried, 0 to 1 (src/index.css). */
const SEEN = '--passage-seen';

/** The passage was hurried: the copies go and the card comes now, not at their appointed times. */
export function hurryPassageWords(): void {
  const root = document.documentElement;
  if (root.classList.contains(HURRIED_CLASS)) return;
  // The card comes the rest of its way from where it is: one already in sight does not blink.
  const card = document.querySelector('.tutorial-card');
  root.style.setProperty(SEEN, card ? getComputedStyle(card).opacity : '0');
  root.classList.add(HURRIED_CLASS);
}

/** The page that was come to is left: the next passage keeps its own times. */
export function forgetPassageHurry(): void {
  document.documentElement.classList.remove(HURRIED_CLASS);
  document.documentElement.style.removeProperty(SEEN);
}

/** Takes the copies away at once. */
export function dropPassageWords(): void {
  for (const ghost of shown) ghost.remove();
  shown = [];
}

/**
 * Leaves copies of a page's words (`parts`, a selector) over the page that comes,
 * to fade as its own words arrive. `chosen`, a row of a list among them, stays the longest.
 */
export function leavePassageWords(parts: string, chosen: Element | null = null): void {
  dropPassageWords();
  forgetPassageHurry();
  const from = standing(document.querySelectorAll(parts));
  for (const el of from) shown.push(ghostOf(el, chosen && el.contains(chosen) ? chosen : null));
  document.body.append(...shown);
  // A list that was scrolled stays where it was.
  shown.forEach((ghost, i) => {
    const now = ghost.querySelectorAll('*');
    from[i]?.querySelectorAll('*').forEach((part, j) => {
      if (part.scrollTop > 0) now[j]?.scrollTo(0, part.scrollTop);
    });
  });
  setTimeout(dropPassageWords, PASSAGE.nameOutAtMs + PASSAGE.nameOutMs);
}
