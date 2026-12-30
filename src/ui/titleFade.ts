import { useLayoutEffect, type RefObject } from 'react';

/** When the title that came with the page began to fade in; null when the page brought none. */
let began: CSSNumberish | null = null;

/** Notes the fade of the title in the page's own HTML, before the app takes that title's place. */
export function keepTitleFade(root: HTMLElement): void {
  began = root.querySelector('.landing-title h1')?.getAnimations()[0]?.startTime ?? null;
}

/**
 * The app's title goes on with that fade instead of starting it again. Only the first title does:
 * coming back to the landing later fades the title in as usual.
 */
export function useTitleFade(title: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const fade = title.current?.getAnimations()[0];
    if (fade && began !== null) fade.startTime = began;
    return () => {
      began = null;
    };
  }, [title]);
}
