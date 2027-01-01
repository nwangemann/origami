// three.js marks its `Clock` as deprecated and says so whenever one is made, and React Three Fiber
// makes one for every canvas, so each page would open with a warning about code this site does not
// hold. three's own hook for its messages leaves out that one sentence and passes on every other,
// as three would print it. It goes when React Three Fiber stops using `Clock`.
import { setConsoleFunction } from 'three';

const CLOCK = 'THREE.Clock: This module has been deprecated. Please use THREE.Timer instead.';

export function leaveOutClockNotice(): void {
  setConsoleFunction((type, message, ...params) => {
    if (message !== CLOCK) console[type](message, ...params);
  });
}
