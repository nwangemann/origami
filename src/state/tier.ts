// The quality tier: what the scene turns down on a device that cannot keep its
// display's pace. `?tier=low` or `?tier=high` in the address the page opens on forces one;
// otherwise the scene measures its first frames, hidden, and settles the tier before it is shown
// (`TierProbe` in `src/scene/Stage.tsx`). The choice holds for the page visit, and a measured one
// is kept on the device for `TIER_PROBE.keepDays`: visits in that time use it and measure nothing.
import { create } from 'zustand';
import { TIER_PROBE } from '../design/pages.ts';
import { milestone } from './milestones.ts';

export type Tier = 'high' | 'low';

const DAY_MS = 86_400_000;

/** What the device keeps of a measured tier: `{ tier, at }`, `at` in ms since 1970. */
export const TIER_KEY = 'origami:v1:tier';

const isTier = (v: unknown): v is Tier => v === 'low' || v === 'high';

/** The tier measured on an earlier visit; null where none is kept, or it is too old or malformed. */
function keptTier(): Tier | null {
  try {
    const kept = JSON.parse(localStorage.getItem(TIER_KEY) ?? 'null') as Record<
      string,
      unknown
    > | null;
    if (!isTier(kept?.tier) || typeof kept.at !== 'number') return null;
    const age = Date.now() - kept.at;
    // A time still to come is a clock that was set back: it says nothing of the tier's age.
    return age >= 0 && age < TIER_PROBE.keepDays * DAY_MS ? kept.tier : null;
  } catch {
    return null; // blocked, or not JSON
  }
}

function keepTier(tier: Tier): void {
  try {
    localStorage.setItem(TIER_KEY, JSON.stringify({ tier, at: Date.now() }));
  } catch {
    // Not kept: the next visit measures again.
  }
}

function forcedTier(): Tier | null {
  if (typeof location === 'undefined') return null;
  const asked = new URLSearchParams(location.search).get('tier');
  return isTier(asked) ? asked : null;
}

export const useTier = create<{ tier: Tier; settled: boolean }>(() => {
  const forced = forcedTier();
  const kept = forced === null ? keptTier() : null;
  const tier = forced ?? kept;
  if (tier !== null) milestone('tier', { tier, frameMs: null, remembered: kept !== null });
  return { tier: tier ?? 'high', settled: tier !== null };
});

/** For per-frame readers: whether the tier is chosen (the scene may be shown). */
export const tierSettled = (): boolean => useTier.getState().settled;

/**
 * Settles the tier from the measured frames: `medianMs` is the median time between frames drawn
 * on the high tier, or null when too few were drawn in the time allowed. That says more of the
 * moment than of the device, so it is not kept.
 */
export function settleTier(medianMs: number | null): void {
  if (useTier.getState().settled) return;
  const low = medianMs === null || medianMs > TIER_PROBE.lowAboveMs;
  const tier = low ? 'low' : 'high';
  milestone('tier', { tier, frameMs: medianMs, remembered: false });
  if (medianMs !== null) keepTier(tier);
  useTier.setState({ tier, settled: true });
}
