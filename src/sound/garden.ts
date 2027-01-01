// The garden's sound, made with the Web Audio API alone: air, leaves, far water, a drop now and
// then, and paper as a fold lands. It knows nothing of pages or of the visitor's choice
// (`src/state/sound.ts`), and plays into any context, one that renders to memory too.
import { pressedPaper, randomFrom, runningWater, softNoise, type Random } from './noise.ts';
import { AIR, DROP, FADE, LEAVES, MADE, PAPER, WATER } from './numbers.ts';

export interface Garden {
  /** Comes up to its own level from wherever it is, and drops begin to fall. */
  begin: () => void;
  /** Goes to silence, sooner when the page is `hidden`; the answer is how long that takes, seconds. */
  end: (hidden: boolean) => number;
  /** Paper is pressed down. */
  fold: () => void;
  /** One drop falls, `after` seconds from now. */
  drop: (after?: number) => void;
}

type Swells = readonly (readonly [share: number, seconds: number])[];

function bufferOf(
  ctx: BaseAudioContext,
  samples: Float32Array<ArrayBuffer>,
  rate: number,
): AudioBuffer {
  const buffer = ctx.createBuffer(1, samples.length, rate);
  buffer.copyToChannel(samples, 0);
  return buffer;
}

/** A gain of `level` that slow swells move, each from its own place in its round. */
function swelling(ctx: BaseAudioContext, level: number, swells: Swells, random: Random): GainNode {
  const gain = new GainNode(ctx, { gain: level });
  for (const [share, seconds] of swells) {
    // An oscillator begins at the start of its round: two of them, a quarter apart, begin anywhere.
    const at = random() * 2 * Math.PI;
    const wave = new PeriodicWave(ctx, {
      real: [0, Math.sin(at)],
      imag: [0, Math.cos(at)],
      disableNormalization: true,
    });
    const swell = new OscillatorNode(ctx, { frequency: 1 / seconds, periodicWave: wave });
    swell.connect(new GainNode(ctx, { gain: level * share })).connect(gain.gain);
    swell.start();
  }
  return gain;
}

/** Plays a piece round and round, from a chance place in it. */
function playRound(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
  pan: number,
  random: Random,
): AudioNode {
  const source = new AudioBufferSourceNode(ctx, { buffer, loop: true });
  source.start(0, random() * buffer.duration);
  return source.connect(new StereoPannerNode(ctx, { pan }));
}

/** Makes the garden's sound, silent until it is faded in. It is made in
 * slices, so the scene keeps drawing meanwhile. */
export async function makeGarden(ctx: BaseAudioContext, seed: number): Promise<Garden> {
  const random = randomFrom(seed);
  const whole = new GainNode(ctx, { gain: 0 });
  whole.connect(ctx.destination);

  const air = swelling(ctx, AIR.level, AIR.swells, random);
  const under = new BiquadFilterNode(ctx, { type: 'highpass', frequency: AIR.highpassHz, Q: 0 });
  const over = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: AIR.lowpassHz, Q: 0 });
  under.connect(over).connect(air).connect(whole);
  const leaves = swelling(ctx, LEAVES.level, LEAVES.swells, random);
  const thin = new BiquadFilterNode(ctx, {
    type: 'bandpass',
    frequency: LEAVES.centerHz,
    Q: LEAVES.width,
  });
  thin.connect(leaves).connect(whole);
  for (const { seconds, pan } of AIR.pieces) {
    const noise = bufferOf(ctx, await softNoise(seconds, random), MADE.sampleRate);
    const heard = playRound(ctx, noise, pan, random);
    heard.connect(under);
    heard.connect(thin);
  }

  const far = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: WATER.lowpassHz, Q: 0 });
  far.connect(new GainNode(ctx, { gain: WATER.level })).connect(whole);
  for (const { seconds, pan } of WATER.pieces) {
    const water = bufferOf(ctx, await runningWater(seconds, random), MADE.sampleRate);
    playRound(ctx, water, pan, random).connect(far);
  }

  const papers = Array.from({ length: PAPER.kinds }, () =>
    bufferOf(ctx, pressedPaper(random), PAPER.sampleRate),
  );
  let last = 0;
  let foldedAt = -Infinity;

  const fadeTo = (level: 0 | 1, seconds: number): void => {
    const now = ctx.currentTime;
    const from = whole.gain.value;
    whole.gain.cancelScheduledValues(now);
    whole.gain.setValueAtTime(from, now);
    whole.gain.linearRampToValueAtTime(level, now + seconds);
  };
  let falling = 0;
  const dropLater = (): void => {
    const pause = DROP.leastSeconds + Math.random() * (DROP.mostSeconds - DROP.leastSeconds);
    falling = self.setTimeout(() => {
      garden.drop();
      dropLater();
    }, pause * 1000);
  };

  const garden: Garden = {
    begin() {
      fadeTo(1, FADE.inSeconds);
      clearTimeout(falling);
      dropLater();
    },
    end(hidden) {
      const seconds = hidden ? FADE.hiddenSeconds : FADE.outSeconds;
      clearTimeout(falling);
      fadeTo(0, seconds);
      return seconds;
    },
    fold() {
      const now = ctx.currentTime;
      if (now - foldedAt < PAPER.gapSeconds) return;
      foldedAt = now;
      last = (last + 1 + Math.floor(random() * (papers.length - 1))) % papers.length;
      const source = new AudioBufferSourceNode(ctx, {
        buffer: papers[last]!,
        playbackRate: 1 + (random() * 2 - 1) * PAPER.detune,
      });
      const gain = new GainNode(ctx, { gain: PAPER.level * (1 - random() * PAPER.softer) });
      source.connect(gain).connect(whole);
      source.start(now);
    },
    drop(after = 0) {
      const at = ctx.currentTime + after;
      const tone = DROP.tonesHz[Math.floor(random() * DROP.tonesHz.length)]!;
      const loud = DROP.level * (0.5 + 0.5 * random());
      const side = new StereoPannerNode(ctx, { pan: (random() * 2 - 1) * DROP.spread });
      side.connect(whole);
      for (const { times, share, seconds } of DROP.parts) {
        const part = new OscillatorNode(ctx, { frequency: tone * times });
        const ring = new GainNode(ctx, { gain: 0 });
        ring.gain.setValueAtTime(0, at);
        ring.gain.linearRampToValueAtTime(loud * share, at + DROP.attackSeconds);
        ring.gain.setTargetAtTime(0, at + DROP.attackSeconds, seconds);
        part.connect(ring).connect(side);
        part.start(at);
        part.stop(at + seconds * DROP.lasts);
      }
    },
  };
  return garden;
}
