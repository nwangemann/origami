import { defineModel } from '../../engine/dsl/index.ts';
import { windmillBase } from '../_bases/windmill.ts';

// Back-up (white) sheet. The base's left and right points become the bows and sterns.
export default defineModel('double-boat', (m) => {
  m.start({ paper: 'square', side: 'back-up' });
  windmillBase(m);
  m.step(
    'half',
    'Fold the top half behind, so one boat lies behind the other.',
    m.fold(m.lineAt(m.pt('O'), 0), { side: 'above', mv: 'mountain' }),
  );
});
