// Every petal's outline and pinks. Alone in its module, so that the paper's code, which draws the
// petal that stays, does not bring the garden's in.
export const PETAL_FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform vec3 uColor;
uniform vec3 uBase;
varying vec2 vUv;
varying float vAlpha;
varying float vShade;
void main() {
  // The outline: narrow at the base (v = 0), round, with a small notch at the tip (v = 1).
  float x = abs(vUv.x - 0.5) * 2.0;
  float v = vUv.y;
  float hw = sqrt(max(0.0, sin(3.14159 * (0.1 + 0.9 * v)))) * (0.55 + 0.45 * v);
  float notch = 0.14 * (1.0 - smoothstep(0.0, 0.3, x));
  float side = hw - x;
  float tip = (1.0 - notch) - v;
  float mask = smoothstep(0.0, fwidth(side) + 1e-4, side) * smoothstep(0.0, fwidth(tip) + 1e-4, tip);
  float a = vAlpha * mask;
  if (a < 0.01) discard;
  vec3 col = mix(uBase, uColor, smoothstep(0.0, 0.35, v)) * vShade;
  gl_FragColor = vec4(col, a);
  #include <fog_fragment>
  #include <colorspace_fragment>
}
`;
