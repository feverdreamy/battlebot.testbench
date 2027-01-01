// What display models are made of. One material draws all of it: every corner of a model says which row of the table below it is, so a
// motor of copper, steel, aluminium, rubber and print is one draw call. It shares its scratches and clouds with client/look/surface.js,
// and its metals have the same colours, so a dressed motor belongs on a plate drawn by that file.
//
//   STUFF[name]                          the table
//   stuffOf('anodised', '#1e6fb8')       → { id, tint: [r, g, b] }          what kit.js writes into the corners
//   stuffMaterial()                      for everything opaque. One for the whole page
//   clearMaterial()                      the same for clear covers, lenses and hoses, drawn afterwards
//   ownMaterial(u, place)                for one thing in the fight: can be cut, burnt, dented and blurred. u: uniforms of the item (surface.js)
//   PATTERN                              fine structure that is drawn, not modelled: strands, thread, knurl, sheets, weave, layers …
//   showInk(renderer)                    resolves when the lettering is there
import { Color, CustomBlending, Data3DTexture, FrontSide, DoubleSide, LinearFilter, LinearMipmapLinearFilter, Matrix4, MaxEquation,
  MeshPhysicalMaterial, NoColorSpace, OneFactor, OneMinusSrcAlphaFactor, RedFormat, SrcAlphaFactor, Texture, UnsignedByteType,
  Vector3 } from 'three';
import { surfaceTextures } from '../look/textures.js';
import { HEAT_TINT, WORN_HEAD, wornParts } from '../look/worn.js';
import { INK, PICTURE } from './ink.js';

const metalRow = (rgb, more) => ({ rgb, metal: 1, rough: 0.3, aniso: 0.5, streak: 0.5, mottle: 0.18, ...more });
const ALUMINIUM = [0.83, 0.84, 0.85], STEEL = [0.52, 0.52, 0.525], NICKEL = [0.61, 0.58, 0.53];

/*
 * rgb      linear colour when nobody chose another; or hex
 * metal rough aniso   as in three.js. The grain runs the way kit.js says: round turned parts, along drawn ones
 * coat coatRough      a clear layer on top: film, enamel, solder mask, gloss paint
 * streak   lines a tool or a die left along the grain
 * grit     fine bumps: castings, moulded plastic with a texture, rubber
 * size     how large the grit is, 1 = about 0.5 mm
 * mottle   uneven gloss, from handling and from making
 * sheen    soft light at grazing angles: rubber, silicone, foam, cloth
 * glow     light that comes through from behind: thin or waxy plastic
 * dust     how much dirt lies in its corners
 * wave     long soft dents: film that has shrunk round something, tape, thick paint
 * worn     what shows where an edge is rubbed through (linear rgb)
 */
export const STUFF = {
  // --- bare metal
  aluminium: metalRow(ALUMINIUM, { rough: 0.32, aniso: 0.55 }),
  'aluminium-cast': metalRow([0.68, 0.69, 0.70], { rough: 0.52, aniso: 0, streak: 0, grit: 0.55, size: 1.4, dust: 0.5 }),
  'aluminium-blasted': metalRow([0.74, 0.75, 0.76], { rough: 0.56, aniso: 0, streak: 0, grit: 0.32, size: 0.5 }),
  steel: metalRow(STEEL, { rough: 0.24, aniso: 0.6 }),
  'steel-turned': metalRow(STEEL, { rough: 0.27, aniso: 0.72, streak: 0.9 }),
  'spring-steel': metalRow([0.34, 0.34, 0.35], { rough: 0.33, aniso: 0.4, mottle: 0.7 }),
  'steel-scale': metalRow([0.068, 0.072, 0.082], { metal: 0.8, rough: 0.45, aniso: 0, streak: 0.1, grit: 0.2, mottle: 0.8, worn: STEEL }),
  stainless: metalRow([0.58, 0.565, 0.54], { rough: 0.22, aniso: 0.6 }),
  'cast-iron': metalRow([0.20, 0.20, 0.205], { metal: 0.9, rough: 0.6, aniso: 0, streak: 0, grit: 0.7, size: 1.5, worn: STEEL }),
  titanium: metalRow([0.42, 0.385, 0.34], { rough: 0.35, aniso: 0.45 }),
  tungsten: metalRow([0.27, 0.265, 0.27], { rough: 0.38, aniso: 0.35 }),
  magnesium: metalRow([0.62, 0.62, 0.60], { rough: 0.5, aniso: 0.25, grit: 0.2 }),
  brass: metalRow([0.80, 0.55, 0.20], { rough: 0.25, aniso: 0.5 }),
  bronze: metalRow([0.62, 0.38, 0.17], { rough: 0.38, aniso: 0.3, mottle: 0.7 }),
  copper: metalRow([0.86, 0.42, 0.26], { rough: 0.28, aniso: 0.35 }),
  // --- plated, dipped, dyed
  zinc: metalRow([0.62, 0.64, 0.66], { rough: 0.33, aniso: 0.3, streak: 0.2, mottle: 0.7 }),
  'zinc-yellow': metalRow([0.70, 0.60, 0.34], { rough: 0.33, aniso: 0.2, streak: 0.2, mottle: 1, worn: [0.62, 0.64, 0.66] }),
  nickel: metalRow(NICKEL, { rough: 0.17, aniso: 0.15, streak: 0.1, mottle: 0.5 }),
  neodymium: metalRow([0.55, 0.54, 0.52], { rough: 0.2, aniso: 0, streak: 0, mottle: 0.9 }),
  chrome: metalRow([0.72, 0.73, 0.75], { rough: 0.07, aniso: 0.1, streak: 0.06, mottle: 0.25 }),
  gold: metalRow([0.98, 0.70, 0.26], { rough: 0.2, aniso: 0.1, streak: 0.1 }),
  solder: metalRow([0.66, 0.665, 0.68], { rough: 0.27, aniso: 0, streak: 0, grit: 0.25, mottle: 0.9 }),
  'black-oxide': metalRow([0.075, 0.075, 0.083], { rough: 0.36, aniso: 0.2, streak: 0.15, mottle: 0.4, coat: 0.5, coatRough: 0.24,
    worn: STEEL }),
  anodised: { rgb: [0.012, 0.012, 0.014], metal: 0.93, rough: 0.33, aniso: 0.25, streak: 0.22, mottle: 0.3, worn: ALUMINIUM },
  'anodised-matt': { rgb: [0.012, 0.012, 0.014], metal: 0.9, rough: 0.5, aniso: 0, grit: 0.22, size: 0.5, mottle: 0.25, worn: ALUMINIUM },
  lamination: metalRow([0.30, 0.31, 0.335], { rough: 0.4, aniso: 0.35, streak: 0.4, mottle: 0.6, coat: 0.25, coatRough: 0.3 }),
  enamel: { rgb: [0.62, 0.20, 0.065], metal: 0.95, rough: 0.27, aniso: 0.55, mottle: 0.5, coat: 0.85, coatRough: 0.13 },
  // --- paint
  paint: { rgb: '#c33b22', rough: 0.42, coat: 0.8, coatRough: 0.14, mottle: 0.15, wave: 0.12, worn: STEEL },
  powder: { rgb: '#24262b', rough: 0.45, coat: 0.45, coatRough: 0.3, grit: 0.5, size: 1.6, mottle: 0.12, wave: 0.12, worn: ALUMINIUM },
  // --- moulded and machined plastic
  nylon: { rgb: '#e6e2d6', rough: 0.44, grit: 0.08, glow: 0.35, mottle: 0.25 },
  'nylon-glass': { rgb: '#1b1c1f', rough: 0.5, grit: 0.34, size: 0.7, streak: 0.12, mottle: 0.35, dust: 0.3, worn: [0.16, 0.16, 0.165] },
  abs: { rgb: '#1e1f22', rough: 0.38, grit: 0.12, size: 0.6, mottle: 0.25 },
  delrin: { rgb: '#1b1b1d', rough: 0.3, streak: 0.3, aniso: 0.2, mottle: 0.2 },
  uhmw: { rgb: '#e6e9e6', rough: 0.42, streak: 0.4, glow: 0.8 },
  phenolic: { rgb: '#4a2413', rough: 0.42, mottle: 0.6 },
  epoxy: { rgb: '#0e0f11', rough: 0.3, coat: 0.5, coatRough: 0.16, mottle: 0.3 },
  chip: { rgb: '#111215', rough: 0.55, grit: 0.35, size: 0.35 },
  ceramic: { rgb: '#c9b48c', rough: 0.46, grit: 0.12, size: 0.4 },
  polyurethane: { rgb: '#c8801c', rough: 0.2, coat: 0.3, coatRough: 0.15, glow: 0.9, mottle: 0.4 },
  // --- soft things
  silicone: { rgb: '#17181a', rough: 0.55, sheen: 0.5, grit: 0.05, mottle: 0.3, dust: 0.25 },
  rubber: { rgb: '#1c1c1d', rough: 0.74, sheen: 0.35, grit: 0.4, size: 0.9, mottle: 0.4, dust: 0.9 },
  foam: { rgb: '#26282b', rough: 0.95, sheen: 0.55, dust: 0.5 },
  cloth: { rgb: '#1a1b1e', rough: 0.86, sheen: 0.7, dust: 0.3 },
  // --- film, tape, paper
  film: { rgb: '#1f2f6b', rough: 0.42, coat: 0.75, coatRough: 0.17, mottle: 0.15, sheen: 0.1, wave: 1 },
  shrink: { rgb: '#121214', rough: 0.42, coat: 0.22, coatRough: 0.34, mottle: 0.25, sheen: 0.12, wave: 0.5 },
  tape: { rgb: '#b06f12', rough: 0.3, coat: 0.85, coatRough: 0.1, glow: 0.3, mottle: 0.2, wave: 1.3 },
  paper: { rgb: '#eeece4', rough: 0.72, grit: 0.06, mottle: 0.2, glow: 0.2 },
  gasket: { rgb: '#3f5d57', rough: 0.85, grit: 0.4, size: 0.6 },
  // --- circuit boards
  mask: { rgb: '#0d4a2c', rough: 0.38, coat: 0.6, coatRough: 0.1, grit: 0.05, mottle: 0.2 },
  fr4: { rgb: '#a39a5c', rough: 0.7, grit: 0.3, size: 0.4, glow: 0.3 },
  ink: { rgb: '#eceae2', rough: 0.5 },
  carbon: { rgb: [0.09, 0.092, 0.098], metal: 0.82, rough: 0.36, aniso: 0.82, coat: 1, coatRough: 0.06, mottle: 0.4 },
  wood: { rgb: '#b78a55', rough: 0.6, streak: 0.8, grit: 0.15 },
  // --- clear (drawn by clearMaterial) and shining
  clear: { rgb: '#dfeef2', rough: 0.08, mottle: 0.2 },
  lens: { rgb: '#ffffff', rough: 0.12, glow: 0.8 },
  lit: { rgb: '#ffffff', rough: 0.3, lit: 6 },
  dark: { rgb: '#050506', rough: 0.95 },
};
const NAMES = Object.keys(STUFF), AT = new Map(NAMES.map((name, k) => [name, k]));

/** Is the stuff with this number (the first of aKind) bare metal? */
export const isMetal = (id) => STUFF[NAMES[id]]?.metal > 0.7;

// The looks the simulation's shapes are tinted with, in this file's words
const LOOK = {
  'steel-ground': 'steel', 'steel-stainless': 'stainless', pla: 'nylon', tpu: 'polyurethane', vinyl: 'film', polycarbonate: 'abs',
  fibreglass: 'mask', ply: 'wood', flux: 'epoxy', googly: 'nylon',
};
export const stuffForLook = (look, colour) => (AT.has(look) && !LOOK[look] ? (colour && look === 'aluminium' ? 'anodised' : look)
  : LOOK[look] ?? 'aluminium');

const known = new Map();
// hex, or linear [r, g, b]. Stored as a square root and squared in the shader
export function tintBytes(colour) {
  const key = Array.isArray(colour) ? colour.join() : colour;
  if (!known.has(key)) {
    const c = Array.isArray(colour) ? { r: colour[0], g: colour[1], b: colour[2] } : new Color(colour);
    known.set(key, [c.r, c.g, c.b].map((x) => Math.round(Math.sqrt(Math.max(0, Math.min(1, x))) * 255)));
  }
  return known.get(key);
}

export function stuffOf(name, colour = null) {
  const id = AT.get(name);
  if (id === undefined) throw new Error(`There is no stuff called "${name}". There is ${NAMES.join(', ')}.`);
  return { id, tint: tintBytes(colour ?? STUFF[name].rgb), row: STUFF[name] };
}

// Fine structure. uv of the corners: x along the grain in mm, y across it in units of the pitch (see kit.js)
export const PATTERN = { none: 0, ink: 1, engraved: 2, raised: 3, decal: 4, strands: 5, thread: 6, knurl: 7, sheets: 8, weave: 9, layers: 10,
  pores: 11, braid: 12, turned: 13 };
export const isDecal = (pattern) => pattern >= 1 && pattern <= 4;

// ---------------------------------------------------------------------------------------------------------------

const TABLE = NAMES.flatMap((name) => {
  const s = STUFF[name], worn = s.worn ?? [0, 0, 0];
  return [s.metal ?? 0, s.rough ?? 0.5, s.aniso ?? 0, s.coat ?? 0, s.coatRough ?? 0.15, s.streak ?? 0, s.grit ?? 0, s.mottle ?? 0,
    s.sheen ?? 0, s.glow ?? 0, s.dust ?? 0.15, 1 / (s.size ?? 1), ...worn, s.worn ? 1 : 0, s.lit ?? 0, s.wave ?? 0, 0, 0];
});
const ROWS = 5;

let inkMade = null, inkReady = null;
function inkTexture() {
  if (inkMade) return inkMade;
  inkMade = new Texture();
  Object.assign(inkMade, { format: RedFormat, type: UnsignedByteType, colorSpace: NoColorSpace, flipY: false,
    minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: 8 });
  if (typeof Image === 'undefined') { inkReady = Promise.resolve(); return inkMade; }       // the tests have no browser
  inkReady = new Promise((done) => {
    const image = new Image();
    image.onload = () => { inkMade.image = image; inkMade.needsUpdate = true; done(); };
    image.src = PICTURE;
  });
  return inkMade;
}
export function showInk(renderer) { inkTexture(); return inkReady.then(() => renderer?.initTexture(inkMade)); }

let whole = null;
const nothingCut = () => {
  if (!whole) { whole = new Data3DTexture(new Uint8Array([0]), 1, 1, 1); whole.format = RedFormat; whole.needsUpdate = true; } return whole;
};

const VERTEX_HEAD = /* glsl */`
attribute vec2 aUv;
attribute vec4 aGrain, aKind, aTint;
varying vec3 vTp, vGrain, vTint;
varying vec2 vUvP;
varying vec4 vMix;
flat varying ivec2 vId;
#ifdef KERF_OWN
  uniform mat4 uPlace;
  uniform float uTyre;
  varying vec3 vObj;
#endif
`;
const VERTEX_BODY = /* glsl */`
vTp = position * 1000.0;
vec3 bent = aGrain.xyz;
#ifdef USE_BATCHING
  bent = mat3(batchingMatrix) * bent; vTp += fract(batchingMatrix[3].xyz * 7.31) * 60.0;
#endif
#ifdef USE_INSTANCING
  bent = mat3(instanceMatrix) * bent; vTp += fract(instanceMatrix[3].xyz * 7.31) * 60.0;
#endif
vGrain = normalMatrix * bent;
vTint = aTint.rgb * aTint.rgb;
vUvP = aUv;
vMix = vec4(aKind.z / 255.0, aKind.w / 255.0, aGrain.w, aTint.a);
vId = ivec2(aKind.xy + 0.5);
#ifdef KERF_OWN
  vObj = (uPlace * vec4(position, 1.0)).xyz;
  if (uTyre > 0.5) {                                          // the floor presses a soft tyre flat, as in surface.js
    vec3 on = (modelMatrix * vec4(transformed, 1.0)).xyz; float deep = 0.0006 - on.z;
    if (deep > 0.0) { vec2 out2 = on.xy - modelMatrix[3].xy; transformed += inverse(mat3(modelMatrix)) * vec3(out2 / max(length(out2), 1e-3) * deep * 0.3, deep); }
  }
#endif
`;
// Print lies on the surface: it is drawn as if it were a hair nearer to the eye, one layer over the other
const VERTEX_PRINT = /* glsl */`
if (vId.y >= 1 && vId.y <= 4) gl_Position = projectionMatrix * vec4(mvPosition.xyz * (0.9992 - 0.0032 * aTint.a), 1.0);
`;

const FRAGMENT_HEAD = /* glsl */`
#define USE_ANISOTROPY
uniform mat3 normalMatrix;
uniform vec4 uStuff[${NAMES.length * ROWS}];
uniform sampler2D tNoise, tScratch, tSlope, tInk;
uniform float uWear;
varying vec3 vTp, vGrain, vTint;
varying vec2 vUvP;
varying vec4 vMix;
flat varying ivec2 vId;
#ifdef KERF_OWN
  uniform mat3 uFrame;
  uniform vec3 uOrigin;
  uniform float uBurnt, uBlur;
  uniform vec4 uHits[8];
  uniform vec4 uHitDir[8];
  uniform int uHitCount;
  uniform sampler2D uSweep;
  uniform vec3 uSpinAt, uSpinAxis, uSweepBox;
  uniform highp sampler3D uCut;
  uniform vec3 uCutAt, uCutSize;
  uniform float uCutOn;
  uniform mat4 uPlace;
  varying vec3 vObj;
  vec3 gN, gPX, gPY;                                          // the skin's normal and one pixel to the side and up, in the item's frame (mm)
  ${WORN_HEAD}${HEAT_TINT}
  // For how much of a turn there is something at this place. exactly: of the one ring it lies in, or a thin flange would look half empty
  vec2 ringAt(vec3 p) { p -= uSpinAt; float deep = dot(p, uSpinAxis); return vec2(length(p - uSpinAxis * deep) / uSweepBox.x, (deep - uSweepBox.y) / uSweepBox.z); }
  float always(vec3 p) { return texture2D(uSweep, ringAt(p)).g; }
  float exactly(vec3 p) { ivec2 most = textureSize(uSweep, 0); return texelFetch(uSweep, clamp(ivec2(ringAt(p) * vec2(most)), ivec2(0), most - 1), 0).g; }
#endif
struct Surf { vec3 albedo; float metal; float rough; float slopeT; float slopeB; float coat; float coatRough; float aniso; float sheen; float glow; float lit; float shade; float alpha; float coatFollows; };
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
// how visible a pattern still is when one period of it covers so many pixels
float shown(float periodsPerPixel) { return 1.0 - smoothstep(0.22, 0.62, periodsPerPixel); }
`;

const SURFACE = /* glsl */`
void dressed(out Surf s) {
  int row = vId.x * ${ROWS}, pattern = vId.y;
  vec4 a = uStuff[row], b = uStuff[row + 1], c = uStuff[row + 2], worn = uStuff[row + 3];
  bool print = pattern >= 1 && pattern <= 3;
  vec2 uv = vUvP, m = print ? vTp.xz + vTp.y * 0.7 : uv;                      // m: mm on the surface, for everything that is not a pattern
  float mm = max(length(dFdx(vTp)), length(dFdy(vTp)));
  float shade = vMix.x, edge = vMix.y;
  #ifdef KERF_OWN
    if (pattern == ${PATTERN.decal} && uBlur > 0.5) discard;                    // a label goes round with the rest, and nobody sees it
  #endif
  if (pattern == ${PATTERN.strands} || pattern == ${PATTERN.thread} || pattern == ${PATTERN.sheets} || pattern == ${PATTERN.knurl} || pattern == ${PATTERN.braid} || pattern == ${PATTERN.layers}) m = vec2(uv.x + vTp.y, dot(vTp, vec3(0.7, 0.6, 0.5)));

  vec4 cloud = texture2D(tNoise, m / 53.0 + 0.13), close = texture2D(tNoise, m * c.w / 14.0), marks = texture2D(tScratch, m / 90.0);
  vec2 lane = pattern == ${PATTERN.turned} ? vec2(3.0, length(uv)) : m;       // which line a tool drew this place in
  float streak = b.y > 0.0 ? (texture2D(tScratch, vec2(lane.x / 160.0, lane.y / 17.0)).r - 0.5) : 0.0;
  vec4 bump = texture2D(tSlope, m * c.w / 26.0) * 2.0 - 1.0;

  s.albedo = vTint * (1.0 + streak * b.y * 0.22) * (1.0 + (cloud.r - 0.5) * b.w * 0.16);
  s.metal = a.x; s.aniso = a.z;
  s.rough = a.y + streak * b.y * 0.13 + (cloud.r - 0.5) * b.w * 0.14 + (close.g - 0.5) * mix(0.10, 0.05, a.x) - vMix.z * 0.35;
  s.coat = a.w; s.coatRough = b.x + (cloud.g - 0.5) * b.w * 0.10 + smoothstep(0.35, 0.9, marks.g) * 0.12; s.coatFollows = 0.0;
  s.slopeT = bump.x * b.z * 0.9 + bump.z * 0.05; s.slopeB = bump.y * b.z * 0.9 + bump.w * 0.05 + streak * b.y * 0.16 * (1.0 - smoothstep(0.02, 0.2, mm));
  float wave = uStuff[row + 4].y;
  if (wave > 0.0) { vec2 far = texture2D(tSlope, vec2(m.x / 760.0, m.y / 430.0) + 0.37).rg * 2.0 - 1.0, pull = texture2D(tSlope, vec2(m.x / 420.0, m.y / 70.0)).rg * 2.0 - 1.0; s.slopeT += (far.x * 0.10 + pull.x * 0.015) * wave; s.slopeB += (far.y * 0.12 + pull.y * 0.03) * wave; s.coatFollows = 0.9; }
  s.sheen = c.x; s.glow = c.y; s.lit = uStuff[row + 4].x; s.shade = shade; s.alpha = 1.0;
  if (b.z > 0.0) s.albedo *= 1.0 - b.z * 0.22 * smoothstep(0.55, 0.2, close.g);

  if (print) {
    // lettering: the picture holds the distance to the edge of every glyph
    vec2 size = vec2(${INK.size[0]}.0, ${INK.size[1]}.0), step = 1.0 / size, px = max(abs(dFdx(uv * size)), abs(dFdy(uv * size)));
    float d = (texture2D(tInk, uv).r - 0.5) * ${(INK.spread * 2).toFixed(1)}, w = max(max(px.x, px.y) * 0.75, 0.05);
    vec2 g = vec2(texture2D(tInk, uv + vec2(step.x, 0.0)).r - texture2D(tInk, uv - vec2(step.x, 0.0)).r, texture2D(tInk, uv - vec2(0.0, step.y)).r - texture2D(tInk, uv + vec2(0.0, step.y)).r) * ${INK.spread.toFixed(1)};
    float clear = 1.0 - smoothstep(0.6, 2.2, w);
    if (pattern == ${PATTERN.ink}) { s.alpha = smoothstep(-0.5, 0.5, d / w) * (1.0 - 0.8 * smoothstep(0.62, 0.8, marks.g + marks.b * 1.2)); s.slopeT *= 0.4; s.slopeB *= 0.4; }
    else if (pattern == ${PATTERN.engraved}) {
      // cut or etched: dark at the foot of the walls, a bright line on the rim towards the light
      float band = (1.0 - smoothstep(0.0, 2.6, abs(d - 0.8))) * clear; s.alpha = smoothstep(-0.5, 0.5, (d + 0.9) / w);
      s.slopeT = -g.x * band * 1.9; s.slopeB = -g.y * band * 1.9; s.shade *= mix(1.0, 0.55, smoothstep(0.2, 2.4, d));
    } else {
      // moulded or cast: stands proud, with a small foot
      float band = (1.0 - smoothstep(0.0, 2.4, abs(d + 0.6))) * clear; s.alpha = smoothstep(-0.5, 0.5, (d + 2.6) / w);
      s.slopeT += g.x * band * 1.7; s.slopeB += g.y * band * 1.7; s.shade *= mix(1.0, 0.72, (1.0 - smoothstep(0.0, 1.6, abs(d + 2.2))) * clear); s.rough -= 0.06 * smoothstep(0.0, 1.0, d);
    }
    #ifdef KERF_OWN
      s.alpha *= 1.0 - 0.92 * uBlur;                                          // nobody can read it while it spins
    #endif
    if (s.alpha < 0.09) discard;                                              // it lies nearer than the face and would hide it
  } else if (pattern == ${PATTERN.strands}) {
    // round wires side by side, not laid by a machine that is perfect
    float y = uv.y + (texture2D(tNoise, vec2(uv.x / 70.0, floor(uv.y) * 0.171)).r - 0.5) * 0.5 * vMix.w, f = fract(y) * 2.0 - 1.0, v = shown(fwidth(uv.y));
    float round_ = f / sqrt(max(1.0 - f * f * 0.97, 0.05));
    s.slopeB -= round_ * v; s.shade *= mix(0.80, 1.0 - 0.75 * smoothstep(0.55, 1.0, abs(f)), v);
    s.albedo *= 0.86 + 0.28 * hash11(floor(y) + 3.0); s.rough += (1.0 - v) * 0.16; s.coatFollows = v;
  } else if (pattern == ${PATTERN.thread}) {
    float f = fract(uv.y), v = shown(fwidth(uv.y)), up = f < 0.5 ? 1.0 : -1.0, crest = abs(f - 0.5) * 2.0;      // 0 on the crest, 1 at the root
    s.slopeB += up * 1.35 * smoothstep(0.02, 0.22, crest) * smoothstep(1.0, 0.86, crest) * v;
    s.shade *= mix(0.72, 1.0 - 0.72 * smoothstep(0.35, 1.0, crest), v); s.rough += (1.0 - v) * 0.12; edge = max(edge, (1.0 - smoothstep(0.0, 0.2, crest)) * 0.9 * v);
  } else if (pattern == ${PATTERN.knurl}) {
    float p = fract(uv.x + uv.y) - 0.5, q = fract(uv.x - uv.y) - 0.5, v = shown(max(fwidth(uv.x), fwidth(uv.y)) * 1.4), hp = 0.5 - abs(p), hq = 0.5 - abs(q);
    float low = min(hp, hq), sp = sign(p), sq = sign(q), flat_ = smoothstep(0.42, 0.34, low);
    if (hp < hq) { s.slopeT -= sp * 0.95 * v * flat_; s.slopeB -= sp * 0.95 * v * flat_; } else { s.slopeT -= sq * 0.95 * v * flat_; s.slopeB += sq * 0.95 * v * flat_; }
    s.shade *= mix(0.8, 0.42 + 0.58 * smoothstep(0.0, 0.26, low), v); edge = max(edge, (1.0 - flat_) * 0.8 * v); s.aniso *= 1.0 - v;
  } else if (pattern == ${PATTERN.sheets}) {
    float id = floor(uv.y), f = fract(uv.y) - 0.5, v = shown(fwidth(uv.y));
    s.albedo *= 1.0 + (hash11(id + 7.0) - 0.5) * 0.35; s.rough += (hash11(id) - 0.5) * 0.12; s.slopeB -= f * 1.4 * smoothstep(0.25, 0.5, abs(f)) * v;
    s.shade *= mix(0.9, 1.0 - 0.6 * smoothstep(0.36, 0.5, abs(f)), v);
  } else if (pattern == ${PATTERN.weave}) {
    // 2 × 2 twill, tows 2 mm wide, under a clear layer of resin
    vec2 q = uv / 2.0, cell = floor(q), f = fract(q) - 0.5; float v = shown(mm / 3.2), warp = mod(cell.x - cell.y, 4.0) < 2.0 ? 1.0 : 0.0;
    float strand = 0.5 + 0.5 * sin(mix(q.y, q.x, warp) * 37.7) * shown(mm / 0.33), dip = mix(mod(q.x - cell.y - 2.0, 4.0), mod(q.y - cell.x, 4.0), warp), gap = smoothstep(0.75, 1.0, abs(mix(f.y, f.x, warp)) * 2.0);
    s.albedo = mix(vec3(0.075, 0.076, 0.08), vTint * (0.75 + 0.5 * strand) * (1.0 - 0.75 * gap), v);
    s.slopeT += mix(dip * 0.055 - 0.11, f.x * 0.5, warp) * v; s.slopeB += mix(f.y * 0.5, dip * 0.055 - 0.11, warp) * v; s.aniso *= warp > 0.5 ? -1.0 : 1.0;
  } else if (pattern == ${PATTERN.layers}) {
    float h = uv.y + (cloud.g - 0.5) * 0.4, lay = fract(h) - 0.5, v = shown(fwidth(uv.y));
    s.slopeB -= lay * 1.5 * v; s.albedo *= mix(1.0, (0.94 + 0.12 * hash11(floor(h))) * (1.0 - 0.45 * smoothstep(0.3, 0.5, abs(lay))), v); s.aniso = 0.5 * v;
  } else if (pattern == ${PATTERN.pores}) {
    // a cut through soft foam: round pits with thin walls between them, two sizes, and patches where the knife left it closed
    vec4 big = texture2D(tScratch, uv / 11.0), small = texture2D(tScratch, uv / 5.3 + 0.4); float v = shown(mm / 0.42), closed = smoothstep(0.30, 0.62, cloud.g), hole = max(smoothstep(0.30, 0.78, big.a) * (1.0 - 0.45 * closed), 0.7 * smoothstep(0.34, 0.8, small.a));
    vec2 lean = vec2(texture2D(tScratch, uv / 11.0 + vec2(0.004, 0.0)).a - big.a, texture2D(tScratch, uv / 11.0 + vec2(0.0, 0.004)).a - big.a);
    s.albedo *= mix(0.92, 1.07 - 0.25 * hole, v); s.shade *= mix(0.95, 1.0 - 0.32 * hole, v); s.slopeT += (bump.x * 0.3 - lean.x * 1.1) * v; s.slopeB += (bump.y * 0.3 - lean.y * 1.1) * v;
  } else if (pattern == ${PATTERN.braid}) {
    vec2 q = vec2(uv.x + uv.y, uv.x - uv.y), cell = floor(q), f = fract(q) - 0.5; float over = mod(cell.x + cell.y, 2.0), v = shown(max(fwidth(q.x), fwidth(q.y)));
    float across = mix(f.x, f.y, over), along = mix(f.y, f.x, over), fibre = sin(across * 44.0) * shown(fwidth(q.x) * 7.0);
    s.slopeT -= (across * 1.2 + along * 0.9) * v * 0.7; s.slopeB -= (mix(1.0, -1.0, over) * across * 1.2 + mix(-1.0, 1.0, over) * along * 0.9) * v * 0.7;
    s.albedo *= mix(1.0, 0.8 + 0.25 * fibre, v); s.shade *= mix(0.8, 1.0 - 0.7 * smoothstep(0.3, 0.5, max(abs(f.x), abs(f.y))), v);
  }

  // rubbed through on the edges that hands and tools touch
  if (worn.w > 0.0) {
    float rub = smoothstep(0.70, 0.98, edge * (0.52 + 1.05 * uWear) + (close.g - 0.5) * 0.7 + (cloud.r - 0.5) * 0.35 + smoothstep(0.5, 0.8, marks.b) * 0.5 * uWear);
    s.albedo = mix(s.albedo, worn.rgb, rub * 0.9); s.metal = mix(s.metal, max(s.metal, step(0.2, worn.r)), rub); s.rough = mix(s.rough, 0.3, rub * 0.7); s.coat *= 1.0 - rub;
  } else if (a.x > 0.5) { s.rough -= edge * 0.06; }
  // dirt stays where nothing rubs it off
  float dirt = c.z * smoothstep(0.75, 0.2, shade) * (0.3 + 0.7 * close.r) * 0.6;
  s.albedo = mix(s.albedo, vec3(0.055, 0.050, 0.044), dirt); s.metal *= 1.0 - dirt; s.rough = mix(s.rough, 0.85, dirt); s.coat *= 1.0 - dirt;

#ifdef KERF_OWN
  vec3 P = (vObj * 1000.0 - uOrigin) * uFrame; gPX = dFdx(P); gPY = dFdy(P);
  for (int k = 0; k < 8; k++) {
    if (k >= uHitCount) break;
    vec3 d = P - uHits[k].xyz, way = uHitDir[k].xyz; float r = uHits[k].w, power = uHitDir[k].w, run = dot(d, way), q = length(vec2(run / 2.4, length(d - way * run))) / r;
    if (q > 1.0) continue;
    float scrape = (1.0 - smoothstep(0.35, 1.0, q)) * smoothstep(0.42, 0.62, close.g * 0.7 + marks.r * 0.4 + 0.45 * (1.0 - q));
    s.slopeT += (close.r - 0.5) * scrape * 1.6 * power; s.slopeB += (close.g - 0.5) * scrape * 1.6 * power;
    s.albedo = mix(s.albedo, worn.w > 0.0 ? worn.rgb : mix(s.albedo, vec3(0.45), a.x > 0.5 ? 0.0 : 0.3), scrape); s.rough = mix(s.rough, a.x > 0.5 ? 0.28 : 0.7, scrape); s.coat *= 1.0 - scrape;
  }
  ${wornParts}
  if (uBurnt > 0.0) {
    float soot = smoothstep(1.0 - uBurnt * 1.25, 1.15 - uBurnt * 0.9, cloud.r * 0.65 + close.g * 0.35);
    s.albedo = mix(s.albedo, vec3(0.012, 0.011, 0.010), soot * 0.95); s.metal *= 1.0 - soot * 0.9; s.rough = mix(s.rough, 0.92, soot); s.coat *= 1.0 - soot; s.sheen *= 1.0 - soot;
  }
#endif
#ifdef KERF_CLEAR
  s.alpha *= vMix.w; s.metal = 0.0;
#endif
}
`;

const NORMAL = /* glsl */`
float faceDirection = gl_FrontFacing ? 1.0 : -1.0;
vec3 normal = normalize(vNormal) * faceDirection;
float keep = 1.0;
#ifdef KERF_OWN
  // what a tooth took away is gone: the picture says for every place whether what is left of the part is nearer, or what was cut out of it
  if (uCutOn > 0.5) { vec3 at = (vObj * 1000.0 - uCutAt) / uCutSize; if (texture(uCut, clamp(at, 0.0, 1.0)).r > 0.5) discard; }
  // Spinning too fast to see: what is there all the way round stays solid. Asked a little way inside the surface, at three depths: the
  // simulation's bell has few sides, and its wall may be thin. A tooth is a window: behind it is seen what does stay, so that a pulley
  // keeps a whole core though it has none between its teeth
  bool core = false;
  if (uBlur > 0.0) {
    mat3 turned = mat3(uPlace) * transpose(normalMatrix);                       // from the camera's frame to the robot's
    vec3 inward = -(turned * normal) * uSweepBox.x;
    keep = mix(1.0, smoothstep(0.80, 0.95, max(max(exactly(vObj + inward * 0.010), exactly(vObj + inward * 0.021)), exactly(vObj + inward * 0.032))), uBlur);
    if (keep < 0.98) {
      vec3 hop = normalize(turned * -vViewPosition) * uSweepBox.x * 0.03, p = vObj;
      for (int k = 0; k < 12; k++) {
        p += hop; if (always(p) < 0.9) continue;
        vec3 out_ = p - uSpinAt; out_ = normalize(out_ - uSpinAxis * dot(out_, uSpinAxis)); float e = uSweepBox.x * 0.04;
        vec3 lean = out_ * (always(p - out_ * e) - always(p + out_ * e)) + uSpinAxis * (always(p - uSpinAxis * e) - always(p + uSpinAxis * e));
        normal = normalize(transpose(turned) * (lean + out_ * 0.01)); if (dot(normal, vViewPosition) < 0.0) normal = -normal;
        keep = mix(keep, 1.0, uBlur); core = uBlur > 0.5; break;
      }
    }
    if (keep < 0.02) discard;
  }
#endif
#ifdef KERF_OWN
  mat3 toRobot = mat3(uPlace) * transpose(normalMatrix); gN = normalize((toRobot * normal) * uFrame);
#endif
Surf surf;
dressed(surf);
#ifdef KERF_OWN
  if (faceDirection < 0.0) { surf.shade *= 0.35; surf.coat = 0.0; }
  if (core) surf.shade = 0.8;
#endif
vec3 nonPerturbedNormal = normal, grain = vGrain - normal * dot(vGrain, normal);
float grainLong = length(grain);
grain = grainLong > 0.02 ? grain / grainLong : normalize(cross(normal, vec3(0.31, 0.95, 0.07)));
vec3 across = cross(normal, grain);
{
  // which way uv.y runs, so that a groove is not taken for a ridge on a mirrored part
  vec3 px = dFdx(vViewPosition), py = dFdy(vViewPosition); vec2 ux = dFdx(vUvP), uy = dFdy(vUvP); float det = ux.x * uy.y - uy.x * ux.y;
  vec3 dv = (px * uy.x - py * ux.x) * (det < 0.0 ? -1.0 : 1.0);
  bool letter = vId.y >= 1 && vId.y <= 3; if (!letter && dot(dv, across) < 0.0) across = -across;
  if (vId.y == ${PATTERN.turned} && dot(vUvP, vUvP) > 0.0001) { vec2 out_ = normalize(vUvP); vec3 g = grain * -out_.y + across * out_.x; across = grain * out_.x + across * out_.y; grain = g; }
}
vec3 smoothNormal = normal;
normal = normalize(normal - grain * surf.slopeT - across * surf.slopeB);
#ifdef KERF_OWN
  if (uWorn > 0.5) { vec3 lean = transpose(toRobot) * (uFrame * gWearSlope); lean -= smoothNormal * dot(lean, smoothNormal); normal = normalize(normal - lean * faceDirection); }
#endif
vec3 clearcoatNormal = normalize(mix(smoothNormal, normal, max(surf.coatFollows, 0.25)));
`;

const PHYSICAL = /* glsl */`
PhysicalMaterial material;
material.diffuseColor = surf.albedo;
material.metalness = surf.metal;
material.diffuseContribution = surf.albedo * (1.0 - surf.metal);
vec3 dxy = max(abs(dFdx(nonPerturbedNormal)), abs(dFdy(nonPerturbedNormal)));
float geometryRoughness = min(max(max(dxy.x, dxy.y), dxy.z), 0.3);
material.roughness = min(clamp(surf.rough, 0.05, 1.0) + geometryRoughness, 1.0);
material.ior = 1.5;
material.specularF90 = 1.0;
material.specularColor = vec3(0.04);
material.specularColorBlended = mix(material.specularColor, surf.albedo, surf.metal);
#ifdef USE_CLEARCOAT
  material.clearcoat = surf.coat;
  material.clearcoatRoughness = min(clamp(surf.coatRough, 0.045, 1.0) + geometryRoughness, 1.0);
  material.clearcoatF0 = vec3(0.04);
  material.clearcoatF90 = 1.0;
#endif
{
  vec3 along = surf.aniso < 0.0 ? across : grain;
  along = normalize(along - normal * dot(along, normal));
  material.anisotropy = grainLong > 0.02 ? abs(surf.aniso) : 0.0;
  material.alphaT = mix(pow2(material.roughness), 1.0, pow2(material.anisotropy));
  material.anisotropyT = along;
  material.anisotropyB = cross(normal, along);
}
`;

// Corners are dark because less of the hall can be seen from there. The key light is dimmed a little too, where its shadow map is too coarse to know.
const FINISH = /* glsl */`
{
  float nv = saturate(dot(normal, geometryViewDir)), open = clamp(surf.shade, 0.02, 1.0);
  #if defined( USE_ENVMAP )
    vec3 around = getIBLIrradiance(normal);
    if (surf.sheen > 0.0) reflectedLight.indirectDiffuse += surf.sheen * pow(1.0 - nv, 3.0) * 0.12 * around * mix(vec3(0.25), surf.albedo * 3.0, 0.5);
    if (surf.glow > 0.0) reflectedLight.indirectDiffuse += surf.glow * 0.32 * BRDF_Lambert(surf.albedo) * getIBLIrradiance(-normal);
  #endif
  vec3 bounced = max(vec3(open), ((open * (2.0404 * surf.albedo - 0.3324) + (-4.7951 * surf.albedo + 0.6417)) * open + (2.7552 * surf.albedo + 0.6903)) * open);      // light goes on inside a corner, and takes its colour (Jimenez 2016)
  float mirror = saturate(pow(nv + open, exp2(-16.0 * material.roughness - 1.0)) - 1.0 + open);
  reflectedLight.indirectDiffuse *= bounced;
  reflectedLight.indirectSpecular *= mix(mirror, 1.0, 0.06);
  reflectedLight.directDiffuse *= mix(1.0, open, 0.55);
  reflectedLight.directSpecular *= mix(1.0, open, 0.8);
  #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect *= mirror; clearcoatSpecularDirect *= mix(1.0, open, 0.8);
  #endif
}
if (surf.lit > 0.0) totalEmissiveRadiance += surf.lit * surf.albedo;
`;

const CLEAR_ALPHA = /* glsl */`
{ float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.0); surf.alpha = clamp(surf.alpha + rim * 0.55 + vMix.y * 0.4, 0.0, 1.0); }
`;

function install(material, uniforms, name) {
  material.userData.u = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERTEX_HEAD)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERTEX_BODY)
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERTEX_PRINT);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <envmap_common_pars_fragment>', FRAGMENT_HEAD + SURFACE + '#include <envmap_common_pars_fragment>')
      .replace('#include <normal_fragment_begin>', NORMAL + (name === 'clear' ? CLEAR_ALPHA : ''))
      .replace('#include <normal_fragment_maps>', '').replace('#include <clearcoat_normal_fragment_begin>',
        '').replace('#include <clearcoat_normal_fragment_maps>', '')
      .replace('#include <lights_physical_fragment>', PHYSICAL)
      .replace('#include <aomap_fragment>', FINISH)
      .replace('#include <opaque_fragment>', 'diffuseColor.a = surf.alpha * keep;\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => 'kerf-parts-' + name;
  return material;
}

const shared = () => {
  const t = surfaceTextures();
  return { tNoise: { value: t.noise }, tScratch: { value: t.scratch }, tSlope: { value: t.slope }, tInk: { value: inkTexture() },
    uStuff: { value: TABLE }, uWear: { value: 0 } };       // new, from the shelf
};
// Alpha also marks what is not the hall, so it never gets less (as in surface.js)
const OPAQUE = { side: FrontSide, clearcoat: 1, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor,
  blendSrcAlpha: OneFactor, blendDstAlpha: OneFactor, blendEquationAlpha: MaxEquation };

// A look has its own lamps and shader. Start it with the same shared textures as the
// shelf. Material.clone() serialises every texture in userData.u to JSON first.
export function freshMaterial(clear = false) {
  const m = install(new MeshPhysicalMaterial(clear ? { transparent: true, depthWrite: false, side: DoubleSide, clearcoat: 1 } : OPAQUE), shared(), clear ? 'clear' : 'plain');
  m.name = clear ? 'clear parts' : 'parts';
  if (clear) m.defines = { ...m.defines, KERF_CLEAR: '' };
  return m;
}

let opaque = null, clear = null;
export function stuffMaterial() { return opaque ??= freshMaterial(); }
export function clearMaterial() { return clear ??= freshMaterial(true); }

const FROM_ITEM = ['uFrame', 'uOrigin', 'uBurnt', 'uBlur', 'uHits', 'uHitDir', 'uHitCount', 'uSweep', 'uSpinAt', 'uSpinAxis', 'uSweepBox', 'uTyre',
  'tWear', 'tStain', 'uTile', 'uWorn', 'uDirt', 'uWearStep'];

/*
 * For one item of a robot that fights. It takes the item's own uniforms from surface.js (dents, soot, blur, the marks of fight/wear.js), so whatever
 * happens to the present mesh happens to the display model too. place: Matrix4 from the component's frame to the robot's, both in metres.
 */
export function ownMaterial(u, place, wear = 0.08) {
  const material = install(new MeshPhysicalMaterial(OPAQUE), {}, 'own');
  const own = { ...shared(), uWear: { value: wear }, uPlace: { value: place ?? new Matrix4() }, uCut: { value: nothingCut() },
    uCutAt: { value: new Vector3() }, uCutSize: { value: new Vector3(1, 1, 1) }, uCutOn: { value: 0 } };
  // Asked for when the program is made, not now: fight/wear.js gives a machine its pictures of marks after look.js has built it
  for (const name of FROM_ITEM) Object.defineProperty(own, name, { get: () => u[name], enumerable: true });
  install(material, own, 'own');
  material.defines = { ...material.defines, KERF_OWN: '' };
  material.userData.u = own;
  return material;
}

/** Takes out of an own material's picture what `field` (worn.js) says is gone. null: whole again */
export function cutOut(material, field) {
  const u = material.userData.u;
  if (u.uCut.value !== nothingCut()) u.uCut.value.dispose();
  if (!field) { u.uCut.value = nothingCut(); u.uCutOn.value = 0; material.side = FrontSide; return; }
  const t = new Data3DTexture(field.data, ...field.size);
  Object.assign(t, { format: RedFormat, type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, unpackAlignment: 1 });
  t.needsUpdate = true;
  u.uCut.value = t; u.uCutAt.value.fromArray(field.at); u.uCutSize.value.fromArray(field.span); u.uCutOn.value = 1;
  material.side = DoubleSide;                                 // one can look into it now
}
