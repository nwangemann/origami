// What the garden's sound is made from: noise, bubbles and paper, worked out as plain samples. No
// audio context here, so a piece is the same wherever it is made.
import { MADE, PAPER, WATER } from './numbers.ts';

export type Random = () => number;

/** A small random source with a seed (mulberry32), 0 to 1. */
export function randomFrom(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Lets the browser draw between two pieces of work. */
const breathe = (): Promise<void> => new Promise((on) => setTimeout(on, 0));

/** Passes the end of `long` into its beginning at equal power: what is left plays round unheard. */
function joined(long: Float32Array, length: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(length);
  out.set(long.subarray(0, length));
  const join = long.length - length;
  for (let i = 0; i < join; i++) {
    const u = ((i / join) * Math.PI) / 2;
    out[i] = out[i]! * Math.sin(u) + long[length + i]! * Math.cos(u);
  }
  return out;
}

/** Scales samples to a root mean square of 1. */
function leveled<T extends Float32Array>(samples: T): T {
  let sum = 0;
  for (const s of samples) sum += s * s;
  const by = 1 / Math.sqrt(sum / samples.length || 1);
  for (let i = 0; i < samples.length; i++) samples[i]! *= by;
  return samples;
}

/** Soft noise with less in it the higher it goes (Kellet's pink filter), to play round. */
export async function softNoise(
  seconds: number,
  random: Random,
): Promise<Float32Array<ArrayBuffer>> {
  const length = Math.round(seconds * MADE.sampleRate);
  const long = new Float32Array(length + MADE.joinSeconds * MADE.sampleRate);
  let a = 0;
  let b = 0;
  let c = 0;
  for (let i = 0; i < long.length; i++) {
    if (i % MADE.sliceSamples === 0) await breathe();
    const white = random() * 2 - 1;
    a = 0.99765 * a + white * 0.099046;
    b = 0.963 * b + white * 0.2965164;
    c = 0.57 * c + white * 1.0526913;
    long[i] = a + b + c + white * 0.1848;
  }
  return leveled(joined(long, length));
}

/** Water running over stones a way off: bubbles at chance times, to play round. */
export async function runningWater(
  seconds: number,
  random: Random,
): Promise<Float32Array<ArrayBuffer>> {
  const rate = MADE.sampleRate;
  const length = Math.round(seconds * rate);
  const long = new Float32Array(length + MADE.joinSeconds * rate);
  const { perSecond, lowHz, highHz, rise, longSeconds, shortSeconds } = WATER;
  const count = Math.round((long.length / rate) * perSecond);
  for (let k = 0; k < count; k++) {
    if (k % MADE.sliceBubbles === 0) await breathe();
    const at = Math.floor(random() * long.length);
    // Even in pitch, not in hertz.
    const u = random();
    const hz = lowHz * (highHz / lowHz) ** u;
    const fade = longSeconds * (shortSeconds / longSeconds) ** u;
    // A low one is no louder than a high one, though it lasts longer; none stands out.
    const loud = (0.35 + 0.65 * random()) * Math.sqrt(shortSeconds / fade);
    const lasts = Math.min(long.length - at, Math.round(fade * 6 * rate));
    let turn = 0;
    for (let i = 0; i < lasts; i++) {
      const t = i / rate;
      const swell = Math.min(1, t / (fade * 0.25));
      long[at + i]! += Math.sin(turn) * loud * swell * Math.exp(-t / fade);
      turn += (2 * Math.PI * hz * (1 + (rise * t) / fade)) / rate;
    }
  }
  return leveled(joined(long, length));
}

/** One paper sound, its highest peak at 1. */
export function pressedPaper(random: Random): Float32Array<ArrayBuffer> {
  const { sampleRate: rate, seconds, brush, crackle, pat } = PAPER;
  const out = new Float32Array(Math.round(seconds * rate));
  const share = (hz: number): number => 1 - Math.exp((-2 * Math.PI * hz) / rate);
  const high = share(brush.highHz);
  const low = share(brush.lowHz);
  const deep = share(pat.highHz);
  let h1 = 0;
  let h2 = 0;
  let l1 = 0;
  let d1 = 0;
  let d2 = 0;
  let grain = 0;
  const grainFade = Math.exp(-1 / (crackle.grainSeconds * rate));
  // The hand is not even: the brush wavers slowly at chance.
  let waver = 1;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const white = random() * 2 - 1;
    h1 += high * (white - h1);
    h2 += high * (h1 - h2);
    l1 += low * (h2 - l1);
    waver += 0.002 * (0.4 + 1.2 * random() - waver);
    const along = t / brush.riseSeconds;
    const swell = along < 1 ? along * along * (3 - 2 * along) : 1;
    const hand = swell * Math.exp(-Math.max(0, t - brush.riseSeconds) / brush.fallSeconds);
    if (random() < (crackle.perSecond / rate) * hand) grain = random() ** 2;
    grain *= grainFade;
    d1 += deep * (white - d1);
    d2 += deep * (d1 - d2);
    const under = Math.exp(-(((t - pat.atSeconds) / pat.widthSeconds) ** 2));
    out[i] =
      (h2 - l1) * hand * waver * brush.share +
      grain * h1 * crackle.share +
      d2 * under * pat.share * 4;
  }
  let peak = 0;
  for (const s of out) peak = Math.max(peak, Math.abs(s));
  // The last hundredth of a second goes to nothing, so the end is no click.
  const tail = Math.round(rate / 100);
  for (let i = 0; i < out.length; i++) {
    out[i]! *= Math.min(1, (out.length - 1 - i) / tail) / (peak || 1);
  }
  return out;
}
