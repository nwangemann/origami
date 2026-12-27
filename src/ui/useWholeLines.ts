import { useEffect, type RefObject } from 'react';

/** The custom properties the styles read: how much of the box's foot is cut, and a line's height. */
const CUT_VAR = '--words-cut';
const FADE_VAR = '--words-fade';

const verticalPadding = (el: HTMLElement): number => {
  const style = getComputedStyle(el);
  return parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
};

/**
 * Fits the box to whole lines, or with `off` undoes it. With more words below, the line the
 * lower edge cuts through is hidden and the last whole line fades out (the styles' mask, from
 * `data-more` and the two properties); at the end of the words nothing fades, and a line the
 * upper edge cuts through is hidden once the words are scrolled. A box that scrolls
 * takes a place in the tab order, so the arrow keys can scroll it.
 */
function fitToWholeLines(el: HTMLElement, off = false): void {
  // Words that rise as they come in reach past a box for a moment: only a box that scrolls, with
  // its words laid out (`offsetHeight` leaves the rise out) higher than itself, holds more.
  const laid = el.firstElementChild instanceof HTMLElement ? el.firstElementChild.offsetHeight : 0;
  const over =
    !off &&
    getComputedStyle(el).overflowY === 'auto' &&
    laid > el.clientHeight + 1 - verticalPadding(el) &&
    el.scrollHeight - el.clientHeight > 1;
  let cut = 0;
  let line = 0;
  let above = 0;
  if (over) {
    const box = el.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(el);
    // Each rectangle is a line of text or a whole paragraph: the lowest that ends inside the box.
    let whole = box.top;
    // And, once the words are scrolled, the highest that starts inside it.
    let first = box.bottom;
    for (const rect of range.getClientRects()) {
      if (rect.height <= 0) continue;
      if (rect.bottom <= box.bottom + 0.5 && rect.bottom > whole) {
        whole = rect.bottom;
        line = rect.height;
      }
      if (rect.top >= box.top - 0.5 && rect.top < first) first = rect.top;
    }
    cut = Math.max(0, box.bottom - whole);
    above = el.scrollTop > 1 ? Math.max(0, first - box.top) : 0;
  }
  const more = over && el.scrollHeight - el.clientHeight - el.scrollTop > 1;
  el.toggleAttribute('data-more', more);
  if (more) {
    el.style.setProperty(CUT_VAR, `${cut}px`);
    el.style.setProperty(FADE_VAR, `${line}px`);
  } else {
    el.style.removeProperty(CUT_VAR);
    el.style.removeProperty(FADE_VAR);
  }
  // The mask sees to the foot while more follows; the clip to a cut line at the head, and at the
  // foot once the end is reached.
  const foot = more ? 0 : cut;
  el.style.clipPath = above > 0.5 || foot > 0.5 ? `inset(${above}px 0 ${foot}px 0)` : '';
  if (over) el.tabIndex = 0;
  else el.removeAttribute('tabindex');
}

/**
 * Where the step's words scroll because they do not all fit (a phone held sideways with the
 * helpers open, or with a large default font size), the box shows whole lines only, and says that
 * more follows: the line its lower edge would cut through is hidden and the one above it fades
 * out, until the words are scrolled to their end, by touch or, once the box has the focus, by
 * the arrow keys. Nothing changes size or place, and it is measured again whenever the box, its
 * words or its scroll position change.
 */
export function useWholeLines(words: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = words.current;
    if (!el) return;
    const fit = (): void => fitToWholeLines(el);
    fit();
    const resized = new ResizeObserver(fit);
    resized.observe(el);
    const changed = new MutationObserver(fit);
    changed.observe(el, { childList: true, subtree: true, characterData: true });
    el.addEventListener('scroll', fit, { passive: true });
    return () => {
      resized.disconnect();
      changed.disconnect();
      el.removeEventListener('scroll', fit);
      fitToWholeLines(el, true);
    };
  }, [words]);
}
