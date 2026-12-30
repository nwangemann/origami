import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';

// White side up. The sheet is a mirror image: the right of the paper as it lies is u below a half.
// The roof point becomes the fish's nose, and the turned-up bottom half its tail.
export default defineModel('fish', (m) => {
  const right = (v: number) => m.pt([0.25, v]);
  const left = (v: number) => m.pt([0.75, v]);
  const nose = m.pt([0.5, 1]);
  // Where the front flap folds down, on the middle of its paper.
  const root = m.pt([0.5, 0.25]);
  const notch = (side: ReturnType<ModelBuilder['pt']>, end: number, within: number) =>
    m.fold(m.line(root, m.pt([end, 0])), { side, layers: { through: [m.pt([within, 0.1])] } });
  m.start({ paper: 'square', side: 'back-up' });
  m.step(
    'center',
    'Fold the right edge over to the left edge, then unfold.',
    m.foldUnfold(m.line(m.pt([0.5, 0]), nose), { side: 'right' }),
    {
      tip: 'Start with the white side facing up; the colored side becomes the fish.',
      helpers: { tip: true },
    },
  );
  m.step('roof', 'Fold both top corners down to the center crease, making a point.', [
    m.fold(m.lineAt(nose, -45), { side: m.pt('D') }),
    m.fold(m.lineAt(nose, 45), { side: m.pt('C') }),
  ]);
  m.step('sides', 'Fold both side edges in to meet at the center crease.', [
    m.fold(m.lineAt(right(0.25), 90), { side: 'right' }),
    m.fold(m.lineAt(left(0.25), 90), { side: 'left' }),
  ]);
  m.step(
    'up',
    'Fold the bottom edge up to the tip of the point.',
    m.fold(m.lineAt(m.pt('O'), 0), { side: 'below' }),
  );
  m.step(
    'push-right',
    'Push the bottom right corner up between the front and back layers.',
    m.reverseFold(m.lineAt(m.pt('O'), 45), {
      kind: 'inside',
      flap: m.pt([0.25, 0.5], { layer: 'top' }),
    }),
    {
      tip: 'Crease the corner back and forth first, then open the layers a little and push it in.',
      helpers: { watchSlowly: true, tip: true },
    },
  );
  m.step(
    'push-left',
    'Push the bottom left corner up between the layers in the same way.',
    m.reverseFold(m.lineAt(m.pt('O'), -45), {
      kind: 'inside',
      flap: m.pt([0.75, 0.5], { layer: 'top' }),
    }),
    { helpers: { watchSlowly: true } },
  );
  m.step(
    'down',
    'Fold the front flap down along the line between the two side corners.',
    m.fold(m.lineAt(root, 0), {
      side: 'above',
      layers: {
        through: [m.pt([0.4, 0.1]), m.pt([0.6, 0.1]), m.pt([0.1, 0.1]), m.pt([0.9, 0.1])],
      },
    }),
  );
  m.step(
    'tail',
    'Fold both sides of the flap in, creasing from the middle of its top edge to each bottom corner.',
    [notch(right(0.25), 0.25, 0.26), notch(left(0.25), 0.75, 0.74)],
    { tip: 'The flap becomes the tail.', helpers: { tip: true } },
  );
  m.step('turn', 'Turn the paper over.', m.turnOver());
  m.step(
    'swim',
    'Turn the paper a quarter turn counterclockwise, so the fish’s nose points to the left.',
    m.rotate(90),
  );
});
