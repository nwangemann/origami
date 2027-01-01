// The garden's sound: whether the visitor has asked for it, kept on the device, and when it is
// heard. It is off until asked for. A browser lets a page sound only from a press, so a visit that
// finds it asked for begins with the first press anywhere. It is heard on the garden's own pages
// and never while the page is hidden. The audio context outlives the pages, as the scene does, and
// is made only once there is something to hear; the code that fills it (`src/sound`) comes then too.
import { create } from 'zustand';
import { askTwice } from '../askTwice.ts';
import type { Garden } from '../sound/garden.ts';
import { onSettle } from './settling.ts';

/** What the device keeps while the sound is asked for. */
const SOUND_KEY = 'origami:v1:sound';

/** Storage that is blocked reads as silence. */
function kept(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) === '1';
  } catch {
    return false;
  }
}

export const useSound = create<{ on: boolean }>(() => ({ on: kept() }));

const live = {
  ctx: null as AudioContext | null,
  garden: null as Garden | null,
  asked: false,
  /** A page of the garden is up. */
  here: false,
  heard: false,
  /** The timer that rests the context once the sound has gone. */
  rest: 0,
};

/** Brings what is heard in line with the choice, the page and whether it is seen. */
function follow(): void {
  const { ctx, garden } = live;
  if (!ctx || !garden) return;
  const want = useSound.getState().on && live.here && !document.hidden;
  if (want === live.heard) return;
  live.heard = want;
  window.clearTimeout(live.rest);
  if (want) {
    wake(ctx);
    garden.begin();
    onSettle(garden.fold);
  } else {
    onSettle(null);
    // Held still once silent, so a quiet garden costs nothing.
    const silentMs = garden.end(document.hidden) * 1000;
    live.rest = window.setTimeout(() => void ctx.suspend().catch(() => {}), silentMs);
  }
}

/** Refused outside a press, and then asked again at the next. */
const wake = (ctx: AudioContext): void => void ctx.resume().catch(() => {});

/** From a press: the context starts, and what plays in it is fetched and made the first time. */
function begin(): void {
  if (!useSound.getState().on || !live.here || document.hidden) return;
  live.ctx ??= new AudioContext({ latencyHint: 'balanced' });
  const { ctx } = live;
  if (ctx.state !== 'running') wake(ctx);
  if (live.asked) return follow();
  live.asked = true;
  askTwice(() => import('../sound/garden.ts'))
    .then(async ({ makeGarden }) => {
      live.garden = await makeGarden(ctx, Date.now());
      follow();
      // Turned off, or left, while it was being made.
      if (!live.heard) void ctx.suspend().catch(() => {});
    })
    .catch(() => {
      // Nothing to hear: the control says so, and the next press tries again.
      live.asked = false;
      useSound.setState({ on: false });
    });
}

/** The choice stands, and nothing sounds yet: this visit has had no press before. */
export const soundWaits = (): boolean => useSound.getState().on && live.ctx?.state !== 'running';

/** The control's press. */
export function chooseSound(on: boolean): void {
  useSound.setState({ on });
  try {
    if (on) localStorage.setItem(SOUND_KEY, '1');
    else localStorage.removeItem(SOUND_KEY);
  } catch {
    // Not kept: it holds for this visit.
  }
  if (on) begin();
  else follow();
}

/**
 * While a page of the garden is up. A press outside `control` begins a sound that was asked for on
 * an earlier visit, or one the system has stopped; the control's own press is `chooseSound`.
 */
export function hearGarden(control: Element | null): () => void {
  const press = (e: Event): void => {
    if (e.target instanceof Node && control?.contains(e.target)) return;
    if (soundWaits()) begin();
  };
  live.here = true;
  follow();
  // Heard on the way down, so a page that stops the event for itself does not silence the garden.
  window.addEventListener('pointerup', press, true);
  window.addEventListener('keydown', press, true);
  document.addEventListener('visibilitychange', follow);
  return () => {
    live.here = false;
    follow();
    window.removeEventListener('pointerup', press, true);
    window.removeEventListener('keydown', press, true);
    document.removeEventListener('visibilitychange', follow);
  };
}
