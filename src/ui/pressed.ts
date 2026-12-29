import { motion } from '../design/tokens.ts';

/**
 * The pressed look. A browser's own `:active` comes late on a touch screen (it waits to see
 * whether the touch is a scroll), so a quick tap would show nothing. Here a control is marked
 * `data-pressed` the moment a pointer goes down on it, or Space or Enter on the keyboard. The mark
 * stays `motion.pressHoldMs` at least, so a tap shorter than a frame is still seen; it goes at
 * once when the finger slides off the control or the touch becomes a scroll. The stylesheet
 * draws the look from the mark alone.
 */
const PRESSABLE = 'button, a[href]';
const MARK = 'data-pressed';

export function watchPresses(doc: Document = document): () => void {
  let el: Element | null = null;
  let since = 0;
  let pointer = -1;
  const timers = new Map<Element, number>();
  const unmark = (e: Element): void => {
    clearTimeout(timers.get(e));
    timers.delete(e);
    e.removeAttribute(MARK);
  };
  const press = (target: EventTarget | null, id: number): void => {
    const e = target instanceof Element ? target.closest(PRESSABLE) : null;
    if (el) drop(true);
    if (!e || e.matches(':disabled, [aria-disabled="true"]')) return;
    unmark(e);
    el = e;
    pointer = id;
    since = performance.now();
    e.setAttribute(MARK, '');
  };
  /** Lets go: at once, or after what is left of the shortest look. */
  const drop = (atOnce: boolean): void => {
    const e = el;
    if (!e) return;
    el = null;
    const left = motion.pressHoldMs - (performance.now() - since);
    if (atOnce || left <= 0) unmark(e);
    else
      timers.set(
        e,
        window.setTimeout(() => unmark(e), left),
      );
  };
  const onDown = (e: PointerEvent): void => {
    if (e.isPrimary && e.button === 0) press(e.target, e.pointerId);
  };
  const onMove = (e: PointerEvent): void => {
    if (!el || e.pointerId !== pointer) return;
    const r = el.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      drop(true);
  };
  const onUp = (e: PointerEvent): void => {
    if (e.pointerId === pointer) drop(false);
  };
  const onCancel = (e: PointerEvent): void => {
    if (e.pointerId === pointer) drop(true);
  };
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat || (e.key !== ' ' && e.key !== 'Enter')) return;
    press(e.target, -1);
  };
  const onKeyUp = (e: KeyboardEvent): void => {
    if (pointer === -1 && (e.key === ' ' || e.key === 'Enter')) drop(false);
  };
  const away = (): void => drop(true);
  const opts = { capture: true, passive: true } as const;
  doc.addEventListener('pointerdown', onDown, opts);
  doc.addEventListener('pointermove', onMove, opts);
  doc.addEventListener('pointerup', onUp, opts);
  doc.addEventListener('pointercancel', onCancel, opts);
  doc.addEventListener('keydown', onKeyDown, opts);
  doc.addEventListener('keyup', onKeyUp, opts);
  doc.addEventListener('scroll', away, opts);
  window.addEventListener('blur', away);
  return () => {
    doc.removeEventListener('pointerdown', onDown, opts);
    doc.removeEventListener('pointermove', onMove, opts);
    doc.removeEventListener('pointerup', onUp, opts);
    doc.removeEventListener('pointercancel', onCancel, opts);
    doc.removeEventListener('keydown', onKeyDown, opts);
    doc.removeEventListener('keyup', onKeyUp, opts);
    doc.removeEventListener('scroll', away, opts);
    window.removeEventListener('blur', away);
    away();
  };
}
