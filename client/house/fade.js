// Walls that stand in the way dissolve: fewer and fewer of their pixels are drawn, and since every picture is mixed with the ones
// before it, that looks like a soft fade. One number per piece of the set (TAGS in plan.js), 1 = there, 0 = gone.
import { TAGS } from './plan.js';

const N = TAGS.length;
export const fades = { uFade: { value: new Float32Array(N).fill(1) }, uTurn: { value: 0 } };

// vFade = fadeOf(tag); in the vertex shader. Things without a tag never fade
export const FADE_VERTEX = /* glsl */`
uniform float uFade[${N}]; varying float vFade;
float fadeOf(float tag) { int k = int(tag + 0.5); return k < ${N} ? uFade[k] : 1.0; }`;

export const FADE_FRAGMENT = /* glsl */`
varying float vFade; uniform float uTurn;
void dissolve() {
  if (vFade > 0.996) return;
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uTurn, vec2(0.06711056, 0.00583715))));
  if (grain >= vFade) discard;
}`;
