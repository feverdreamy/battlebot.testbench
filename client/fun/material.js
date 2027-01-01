// What looks are made of. It is the shader of the parts (client/parts/stuff.js) with more stuffs, more patterns, lamps that can be
// switched, and
// soft things that swing. Taken from there as it is and added to, so that a chrome horn and a chrome motor are the same chrome.
//
//   FUN, stuffId(name)          the added stuffs, and the number of any of them
//   LOOK                        the added patterns
//   lookMaterial(u, lights, { clear })     u: uniforms of the item it is on (burns, scratches, blur), or null · lights: a Channels
//   new Channels()              colour and brightness of up to 48 lamps of one robot, the picture on its screens, and the sway of its soft things
//
// A lit corner says which lamp it belongs to (param of the kit's pen), a soft one how far it swings (param too).
import {
  ClampToEdgeWrapping, DataTexture, DoubleSide, FloatType, Matrix4, NearestFilter, RGBAFormat, UnsignedByteType, Vector3, Vector4
} from 'three';
import { STUFF, ownMaterial, freshMaterial } from '../parts/stuff.js';

export const FUN = {
  horn: { rgb: '#d8c29a', rough: 0.36, coat: 0.35, coatRough: 0.22, glow: 0.5, streak: 0.8, mottle: 0.7 },
  tooth: { rgb: '#f2ecd8', rough: 0.3, coat: 0.55, coatRough: 0.12, glow: 0.6, mottle: 0.4 },
  gum: { rgb: '#b8443e', rough: 0.3, coat: 0.9, coatRough: 0.1, glow: 0.7, mottle: 0.5 },
  resin: { rgb: '#c8b58a', rough: 0.34, coat: 0.4, coatRough: 0.18, glow: 0.35, mottle: 0.4 },
  rubbery: { rgb: '#c8141f', rough: 0.36, coat: 0.5, coatRough: 0.2, glow: 0.45, sheen: 0.2, mottle: 0.3 },
  hide: { rgb: '#5a1210', rough: 0.55, grit: 0.35, size: 0.8, glow: 1.0, sheen: 0.25, mottle: 0.8 },
  film: { rgb: '#bfe6ea', rough: 0.12, coat: 1, coatRough: 0.06, glow: 0.6 },
  hair: { rgb: '#4a2c17', rough: 0.52, aniso: 0.8, sheen: 0.55, glow: 0.5, dust: 0.2, soft: 1 },
  pile: { rgb: '#6b4a2c', rough: 0.85, sheen: 0.9, glow: 0.35, dust: 0.2, soft: 1 },
  feather: { rgb: '#f6f3ea', rough: 0.66, aniso: 0.4, sheen: 0.55, glow: 0.8, soft: 1 },
  felt: { rgb: '#c3160e', rough: 0.95, sheen: 0.75, glow: 0.35, grit: 0.25, size: 0.7, soft: 1 },
  wool: { rgb: '#2f6db3', rough: 0.95, sheen: 0.85, glow: 0.25, soft: 1 },
  silk: { rgb: '#b3121c', rough: 0.34, aniso: 0.6, sheen: 0.8, glow: 0.7, soft: 1 },
  jelly: { rgb: '#e0607a', rough: 0.32, coat: 0.85, coatRough: 0.1, glow: 0.75, mottle: 0.4, soft: 1 }, // silicone and tongues
  skin: { rgb: '#85868c', rough: 0.72, sheen: 0.35, glow: 0.45, mottle: 0.4, soft: 1 }, // leather that hangs
  card: { rgb: '#e2b23a', rough: 0.6, mottle: 0.2, glow: 0.3 },
  eyeball: { rgb: '#f8f5ec', rough: 0.22, coat: 1, coatRough: 0.03, glow: 0.5 },
  lacquer: { rgb: '#b3121c', rough: 0.3, coat: 1, coatRough: 0.03, mottle: 0.1 },
  candy: { rgb: '#b3121c', metal: 0.96, rough: 0.3, coat: 1, coatRough: 0.03, mottle: 0.15 },
  gilt: { rgb: [0.95, 0.62, 0.2], metal: 1, rough: 0.24, aniso: 0.1, mottle: 0.5 },
  plastic: { rgb: '#1a1b1f', rough: 0.42, coat: 0.25, coatRough: 0.25, mottle: 0.25, glow: 0.1 },
  white: { rgb: '#eef0f0', rough: 0.4, coat: 0.3, coatRough: 0.2, glow: 0.3 },
  black: { rgb: '#050506', rough: 0.55 },
  alu: { rgb: '#c4c8cc', metal: 1, rough: 0.34, aniso: 0.5, streak: 0.6 },
  tin: { rgb: '#c9ccd2', metal: 0.9, rough: 0.35, aniso: 0.3, mottle: 0.6 },
  // print, by how it was put there
  vinyl: { rgb: '#ffffff', rough: 0.38, coat: 0.55, coatRough: 0.16, mottle: 0.15 },
  gloss: { rgb: '#ffffff', rough: 0.34, coat: 1, coatRough: 0.05, mottle: 0.1 },
  flat: { rgb: '#ffffff', rough: 0.86, mottle: 0.2 },
  foil: { rgb: '#ffffff', metal: 0.95, rough: 0.26, aniso: 0.2, mottle: 0.4 },
  spray: { rgb: '#ffffff', rough: 0.72, grit: 0.2, size: 0.4 },
  brushed: { rgb: '#ffffff', rough: 0.46, coat: 0.35, coatRough: 0.25, streak: 1, mottle: 0.4 },
  chalk: { rgb: '#ffffff', rough: 1, grit: 0.5, size: 0.4 },
  rust: { rgb: '#7a3a18', rough: 0.95, grit: 0.8, size: 0.7, mottle: 1 },
  wet: { rgb: '#ffffff', rough: 0.2, coat: 1, coatRough: 0.02 },
};
const ALL = { ...STUFF, ...FUN }, NAMES = Object.keys(ALL), AT = new Map(NAMES.map((n, k) => [n, k]));
export const rowOf = (name) => ALL[name];
export function stuffId(name) {
  const id = AT.get(name);
  if (id === undefined) throw new Error(`There is no stuff called "${name}". There is ${NAMES.join(', ')}.`);
  return id;
}

// Patterns beyond those of the kit. maker.js divides uv by the pen's pitch, so here one is always one hair, one tile, one stitch.
//   fur      shells: edge = how high up the hair                    barbs    a feather: x along the quill, y away from it, 1 = its edge
//   scales   overlapping tiles                                      glitter  flakes
//   knit     stitches · twill   woven cloth                         iris     x, y from the middle, 1 = its rim
//   pixels   uv in lamps of the screen picture                      tube     a glowing tube: pale in the middle, coloured at its edge
//   veins    thin dark lines in a skin                              laid     print: edge = how dense it lies there
//   tress    hair in a lock: x along it, y across, 1 = one hair     photo    a picture somebody brought: uv 0..1 of it, edge as for laid.
//            Its material has that picture where the others have the lamps of screens (picture.js)
export const LOOK = {
  fur: 20, barbs: 21, scales: 22, glitter: 23, knit: 24, twill: 25, pixels: 26, iris: 27, tube: 28, veins: 29, laid: 30, tress: 31, photo: 32
};

const ROWS = 5, TABLE = (() => {
  const data = new Float32Array(NAMES.length * ROWS * 4);
  NAMES.forEach((name, k) => {
    const s = ALL[name], worn = s.worn ?? [0, 0, 0];
    data.set(
      [
        s.metal ?? 0, s.rough ?? 0.5, s.aniso ?? 0, s.coat ?? 0, s.coatRough ?? 0.15, s.streak ?? 0, s.grit ?? 0, s.mottle ?? 0,
        s.sheen ?? 0, s.glow ?? 0, s.dust ?? 0.15, 1 / (s.size ?? 1), ...worn, s.worn ? 1 : 0, s.lit ?? 0, s.wave ?? 0, s.soft
          ?? 0, 0
      ],
      k * ROWS * 4
    );
  });
  const t = new DataTexture(data, ROWS, NAMES.length, RGBAFormat, FloatType);
  t.minFilter = t.magFilter = NearestFilter;
  t.needsUpdate = true;
  return t;
})();

export const CHANNELS = 48, SCREEN = [128, 64];
export class Channels {
  constructor() {
    this.lamps = Array.from({ length: CHANNELS }, () => new Vector4(1, 1, 1, 0));
    this.pixels = new Uint8Array(SCREEN[0] * SCREEN[1] * 4);
    this.picture = new DataTexture(this.pixels, SCREEN[0], SCREEN[1], RGBAFormat, UnsignedByteType);
    Object.assign(
      this.picture,
      {
        minFilter: NearestFilter, magFilter: NearestFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping,
          needsUpdate: true
      }
    );
    this.sway = new Vector3(); this.used = 0;
    this.uniforms = {
      uChan: { value: this.lamps }, tScreen: { value: this.picture }, uSway: { value: this.sway }, uBeat: { value: 0 },
      tStuff: { value: TABLE }
    };
  }
  dispose() { this.picture.dispose(); }
}

const PATTERNS = /* glsl */`
  if (pattern >= 20) {
    float px = max(fwidth(uv.x), fwidth(uv.y)), hair;
    if (pattern == ${LOOK.fur}) {
      // each layer keeps what is left of the hairs at its height; the lower ones are darker. The hairs lie over, a little differently
      // from place to place, so that one sees their sides and not only their ends, and finer ones grow between them
      vec2 nap = (vec2(0.35, 0.9) + (texture2D(tNoise, uv / 41.0).rg - 0.5) * 3.4) * edge * (0.4 + 0.6 * edge), size = vec2(1.0, 1.75);
      float stands = 0.0, r2 = 0.5;
      for (int k = 0; k < 2; k++) {
        vec2 q = (uv - nap) * (k == 0 ? size.x : size.y) + float(k) * 7.31, cell = floor(q), f = fract(q) - 0.5;
        float r1 = hash11(cell.x * 7.13 + cell.y * 131.7), r3 = hash11(cell.x * 3.7 + cell.y * 57.3 + 4.0);
        hair = length(f - (vec2(r1, r3) - 0.5) * 0.5) * 2.0;
        float tall = (k == 0 ? 0.62 : 0.5) + 0.38 * r1 * smoothstep(0.15, 0.6, cloud.g + 0.25), thick = (1.0 - edge / tall) * 1.2;
        if (hair < thick) { stands = 1.0; r2 = r3; }
      }
      if (edge > 0.02 && stands < 0.5) discard;
      float v = shown(px); // from far off the hairs are not to be told apart, and dark roots would be a rash
      s.albedo *= mix(0.92, 0.6 + 0.42 * edge, v) * (0.88 + 0.24 * r2); s.shade *= mix(0.92, 0.64 + 0.36 * edge, v); edge = 0.0;
    } else if (pattern == ${LOOK.barbs}) {
      float side = sign(uv.y), across = abs(uv.y), run = uv.x - across * 0.75, v = shown(px * 13.0), line = fract(run * 13.0)
        - 0.5, tuft = floor(run / 0.55), gap = fract(run / 0.55);
      float torn = smoothstep(0.72, 1.0, across) * step(hash11(tuft + side * 17.0), 0.42); if (torn > 0.35 && gap < 0.22) discard;
      s.slopeT += line * 0.8 * v;
      s.albedo *= mix(1.0, 0.86 + 0.28 * abs(line) * 2.0, v) * (0.92 + 0.14 * hash11(tuft));
      s.shade *= 0.72 + 0.28 * smoothstep(0.0, 0.25, across);
      if (across < 0.035) { s.albedo = mix(s.albedo, vec3(0.75, 0.68, 0.55), 0.22); s.slopeB += uv.y * 6.0; }
    } else if (pattern == ${LOOK.scales}) {
      // tiles: each point belongs to the lowest scale that reaches it
      vec2 q = uv / vec2(1.0, 0.62); float row = floor(q.y), best = -1.0; vec2 at = vec2(0.0); float id = 0.0;
      for (int k = 1; k >= -1; k--) {
        float r = row + float(k);
        vec2 p = vec2(fract(q.x + mod(r, 2.0) * 0.5) - 0.5, q.y - r);
        float d = length(vec2(p.x, max(0.0, 0.62 - p.y) * 0.62) / vec2(0.5, 0.8));
        if (p.y > -0.65 && d < 1.0) { best = d; at = p; id = floor(q.x + mod(r, 2.0) * 0.5) + r * 37.0; }
      }
      float v = shown(px * 2.2);
      s.slopeT += at.x * 0.9 * v;
      s.slopeB += (at.y - 0.45) * 0.55 * v;
      s.shade *= mix(0.85, 1.0 - 0.75 * smoothstep(0.82, 1.0, best) - 0.25 * smoothstep(0.55, 1.1, at.y), v);
      s.albedo *= 0.85 + 0.3 * hash11(id);
      edge = max(edge, 0.6 * smoothstep(0.75, 0.9, best) * v);
    } else if (pattern == ${LOOK.glitter}) {
      vec2 cell = floor(uv);
      float a1 = hash11(cell.x * 5.3 + cell.y * 91.1), a2 = hash11(cell.x * 13.7 + cell.y * 17.9 + 2.0), v = shown(px);
      s.slopeT += (a1 - 0.5) * 1.1 * v;
      s.slopeB += (a2 - 0.5) * 1.1 * v;
      s.metal = 1.0;
      s.rough = mix(0.42, 0.16, v);
      s.albedo *= 0.7 + 0.6 * a1;
    } else if (pattern == ${LOOK.knit}) {
      vec2 q = uv / vec2(1.0, 0.8);
      float col = floor(q.x), x = fract(q.x) - 0.5, y = fract(q.y - abs(x) * 0.9), v = shown(px * 1.6), body_ = abs(abs(x) - 0.25)
        * 4.0;
      s.slopeT += (abs(x) - 0.25) * sign(x) * 2.6 * v;
      s.slopeB += (y - 0.5) * 1.1 * v;
      s.shade *= mix(0.8, (1.0 - 0.72 * smoothstep(0.6, 1.0, body_)) * (1.0 - 0.45 * smoothstep(0.7, 1.0, abs(y - 0.5) * 2.0)), v);
      s.albedo *= 0.88 + 0.24 * hash11(col * 3.0 + floor(q.y));
    } else if (pattern == ${LOOK.twill}) {
      vec2 q = uv;
      float f = fract(q.x + q.y * 0.5) - 0.5, t = fract(q.y * 2.0) - 0.5, v = shown(px * 1.8);
      s.slopeT += f * 0.7 * v;
      s.slopeB += t * 0.5 * v;
      s.shade *= mix(0.93, 1.0 - 0.3 * abs(f) * 2.0, v);
      s.albedo *= 0.94 + 0.12 * cloud.r;
    } else if (pattern == ${LOOK.pixels}) {
      vec2 cell = floor(uv), f = fract(uv) - 0.5;
      vec4 on = texelFetch(tScreen, ivec2(cell), 0);
      float d = length(f) * 2.0, v = shown(px * 1.3), dot_ = mix(0.5, 1.0 - smoothstep(0.55, 0.85, d), v);
      s.albedo = mix(vec3(0.012), vec3(0.05), dot_);
      s.rough = mix(0.5, 0.25, dot_);
      s.coat = 0.0;
      float level = uChan[int(vMix.w * 255.0 + 0.5)].a;
      // a bent wire in a number tube: only the one that glows can be seen (maker.js: cell)
      if (vMix.x < 0.01 && dot(on.rgb, vec3(level)) < 0.02) discard;
      gLit = on.rgb * on.rgb * level * (5.5 * dot_ + 0.35 * (1.0 - d) * v);
    } else if (pattern == ${LOOK.iris}) {
      float r = length(uv), a = atan(uv.y, uv.x);
      float fibre = texture2D(tScratch, vec2(a * 1.4, r * 0.09)).r + texture2D(tNoise, vec2(a * 2.1, r * 0.25)).r;
      s.albedo *= (0.35 + 1.1 * smoothstep(0.6, 1.5, fibre)) * (0.6 + 0.7 * smoothstep(1.0, 0.45, r));
      s.albedo = mix(s.albedo, s.albedo * vec3(1.6, 1.15, 0.6), smoothstep(0.65, 0.3, r) * 0.7);
      s.shade *= 1.0 - 0.75 * smoothstep(0.84, 1.0, r);
    } else if (pattern == ${LOOK.veins}) {
      float n1 = texture2D(tNoise, uv / 6.0).r, n2 = texture2D(tNoise, uv / 2.3 + 0.3).g, line = min(
        abs(n1 - 0.5) * 9.0, abs(n2 - 0.5) * 12.0
      ), v = shown(px * 1.2);
      s.albedo *= mix(0.85, 0.5 + 0.5 * smoothstep(0.0, 0.5, line), v);
      s.slopeB += (1.0 - smoothstep(0.0, 0.6, line)) * 0.5 * v;
      s.glow *= 0.5 + 0.5 * smoothstep(0.0, 0.5, line);
    } else if (pattern == ${LOOK.tress}) {
      // single hairs, and the strands of five they stick together in: from two metres off only those are seen
      float drift = (texture2D(tNoise, vec2(uv.x / 260.0, uv.y / 90.0)).r - 0.5) * 9.0, y = uv.y + drift, five = y * 0.21,
        v1 = shown(fwidth(y) * 1.2), v5 = shown(fwidth(five) * 1.2), f = fract(y) * 2.0 - 1.0, f5 = fract(five) * 2.0 - 1.0;
      float r1 = hash11(floor(y) + 3.0), r5 = hash11(floor(five) + 11.0);
      s.slopeB -= f * 0.42 * v1 + f5 * 0.5 * v5;
      s.albedo *= 1.0 + (r1 - 0.5) * 0.5 * v1 + (r5 - 0.5) * 0.42 * v5;
      s.shade *= (1.0 - 0.3 * smoothstep(0.55, 1.0, abs(f)) * v1) * (1.0 - 0.5 * smoothstep(0.6, 1.0, abs(f5)) * v5);
    } else if (pattern == ${LOOK.photo}) {
      // its dots are as dark as they are see-through (that is how they can be made smaller without a rim), and written as screens want them
      vec4 ink = texture2D(tScreen, uv); vec3 on = ink.rgb / max(ink.a, 0.004);
      s.albedo = on * (on * (on * 0.305306 + 0.682171) + 0.012523);
      s.alpha = edge * ink.a; edge = 0.0;
      s.alpha *= 1.0 - 0.75 * smoothstep(0.66, 0.84, marks.g + marks.b * 1.2) * step(0.5, s.alpha);
      #ifdef KERF_OWN
        s.alpha *= 1.0 - 0.8 * uBlur;
      #endif
      if (s.alpha < 0.012) discard;
    } else if (pattern == ${LOOK.laid}) {
      s.alpha = edge; edge = 0.0;
      int own = vId.x; if (own == ${AT.get('chalk')}) s.alpha *= smoothstep(0.30, 0.62, close.g * 0.55 + marks.r * 0.5); else if (own == ${AT.get('spray')} || own == ${AT.get('rust')}) s.alpha = smoothstep(0.0, 1.0, s.alpha * 1.45 - (1.0 - s.alpha) * (close.r * 1.1)); else s.alpha *= 1.0 - 0.75 * smoothstep(0.66, 0.84, marks.g + marks.b * 1.2) * step(0.5, s.alpha);
      #ifdef KERF_OWN
        s.alpha *= 1.0 - 0.8 * uBlur;
      #endif
      if (s.alpha < 0.012) discard;
    }
  }
  if (s.lit > 0.0) { vec4 lamp = uChan[int(vMix.w * 255.0 + 0.5)]; gLit = s.albedo * lamp.rgb * lamp.a * s.lit; if (pattern == ${LOOK.tube}) gLit *= 0.55; gCore = pattern == ${LOOK.tube} ? 1.0 : 0.35; s.albedo *= 0.55; s.lit = 0.0; }
`;

const put = (text, anchor, more, how = 'before') => {
  if (!text.includes(anchor))
    throw new Error(`client/parts/stuff.js has changed: "${anchor.slice(0, 50)}" is not in its shader any more. client/fun/material.js builds on it.`);
  return text.replace(anchor, () => (how === 'before' ? more + anchor : how === 'after' ? anchor + more : more));
};

function widened(material, lights, name) {
  const first = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    first(shader, renderer); Object.assign(shader.uniforms, lights.uniforms); delete shader.uniforms.uStuff;
    let v = shader.vertexShader, f = shader.fragmentShader;
    v = put(v, 'attribute vec4 aGrain, aKind, aTint;', '\nuniform vec3 uSway;\nuniform sampler2D tStuff;', 'after');
    // what is soft swings with the robot: further the further it is from where it is held
    v = put(
      v, 'vTp = position * 1000.0;',
      '{ float limp = texelFetch(tStuff, ivec2(4, int(aKind.x + 0.5)), 0).z * aTint.a; transformed += uSway * limp; transformed.z -= dot(uSway, uSway) * limp * 1.6; }\n'
    );
    v = put(
      v, 'if (vId.y >= 1 && vId.y <= 4) gl_Position',
      `if (vId.y == ${LOOK.laid} || vId.y == ${LOOK.photo}) gl_Position = projectionMatrix * vec4(mvPosition.xyz * (0.9994 - 0.0032 * aTint.a), 1.0);\n`
    );
    f = f.replace(
      /uniform vec4 uStuff\[\d+\];/,
      `uniform sampler2D tStuff, tScreen;\nuniform vec4 uChan[${CHANNELS}];\nvec3 gLit = vec3(0.0); float gCore = 0.0;\nvec4 stuffRow(int n) { return texelFetch(tStuff, ivec2(n - (n / ${ROWS}) * ${ROWS}, n / ${ROWS}), 0); }`
    ).replace(/uStuff\[([^\]]+)\]/g, 'stuffRow($1)');
    f = put(f, 'if (pattern == 5 ||', 'if (pattern >= 20) m = vec2(vTp.x + vTp.y * 0.7, vTp.z + vTp.y * 0.6); else ');
    f = put(f, '  // rubbed through on the edges', PATTERNS);
    f = put(
      f, 'if (surf.lit > 0.0) totalEmissiveRadiance += surf.lit * surf.albedo;',
      '{ float face_ = saturate(dot(normal, geometryViewDir)); vec3 hot = vec3(dot(gLit, vec3(0.3, 0.5, 0.2))); totalEmissiveRadiance += mix(gLit, hot, gCore * 0.55 * face_ * face_) * mix(1.0, 0.45 + 0.9 * face_, gCore); }',
      'instead'
    );
    shader.vertexShader = v; shader.fragmentShader = f;
  };
  material.customProgramCacheKey = () => `kerf-fun-${name}`; material.name = `looks ${name}`;
  return material;
}

const PLAIN = new Matrix4();
/** One for each item that wears something: its burns and scratches are the item's */
export function lookMaterial(u, lights, { clear = false, wear = 0.2 } = {}) {
  if (clear) return widened(freshMaterial(true), lights, 'clear');
  if (!u) {
    const own = freshMaterial();
    own.side = DoubleSide;
    return widened(own, lights, 'plain');
  }
  const own = ownMaterial(u, PLAIN, wear); own.side = DoubleSide; return widened(own, lights, 'own');
}
