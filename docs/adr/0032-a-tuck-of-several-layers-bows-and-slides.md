# 32. A tuck of several layers bows and slides in

## Context

A folded letter closes by tucking two thick points under a hem. The tuck guide moves one layer, which rolls into a loop while the pocket opens as a cone ([motion](../motion.md#tuck)). A point eight or ten layers thick does not roll so tightly, and a hem closed on both sides has no single corner to open from. Without a guide the solver takes such a fold and stretches the paper past its limit.

The flat states needed nothing new. A tuck whose cover has two layers has an order when the script names the lower one; named by the upper one, the flap lands between two layers that are joined along the pocket's side, and the layer rules rightly refuse it.

## Decision

**A second guide, `slide.ts`, moves a flap of any number of layers into a pocket** ([ADR 6](0006-motion-tracks.md)). The flap is cut into strips along its line. It turns over bowed, its tip lands flat just short of the mouth, and as the bow flattens the tip slides straight in. The bow has the slope of a strip free to turn at one end and held flat at the other, so its two ends need no fitting. Two numbers are found each frame: the one that brings the foot of the bow to the height of the line, and the one that brings the tip to its distance.

**All layers follow one curve, and thickness is one shared offset.** Each layer is moved off the curve whole, by its distance from the line's axis, in the direction square to the middle of the curve's turn. An offset that is the same for a whole facet stretches nothing. Layers so moved keep their order wherever the curve leans less than a right angle from its middle, and the limit on the bow keeps it there.

**The guide reads the pocket from the two states:** it is whatever lies over the flap where it lands. It refuses paper lying on the flap, a cover between the flap's own layers, a pocket that asks for too deep a bow, and a way in that a closed side of the pocket or higher paper crosses.

## Alternatives rejected

- **Extending the one-layer guide:** its loop shrinks to the thickness of one layer, and a stack cannot follow it.
- **Giving each layer its own curve, longer outside and shorter inside:** nearer to a real stack, but layers joined along a folded edge would have to share points that lie on two curves.
- **Lifting the cover high:** a hem closed on both sides cannot lift without bending the paper beside it, and the flap has to bow in any case.
- **Changing the layer rules or what a tuck does with `into`:** the rules were right, and the author can name either side of the cover.

## Consequences

- The letter's two points play from the guide with strain near zero and no paper through paper.
- A pocket deeper than about a third of the flap's reach, a tuck from underneath and a flap that does not slide straight in are still not covered.
- The one-layer tuck is asked first and plays as before.
