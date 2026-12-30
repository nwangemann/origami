import type { ModelMeta } from '../../engine/types.ts';

const meta: ModelMeta = {
  title: 'Letter',
  difficulty: 2,
  minutes: 4,
  // The sheet of `model.ts`: three wide and four high.
  paper: { shape: 'rectangle', aspect: 4 / 3, sizeCm: { min: 12, ideal: 21, max: 30 } },
  // The buff of old writing paper: every edge of the packet shows on it.
  colorFront: '#CDB58A',
  colorBack: '#F5F1E8',
  // Square to the picture, the pocket at the far left corner.
  finish: { azimuth: -45, elevation: 52 },
  provenance:
    'Traditional. A Dutch soldier’s letter of 1694 is folded this way, and a German book of 1819 teaches it.',
};

export default meta;
