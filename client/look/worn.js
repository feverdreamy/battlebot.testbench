// What a fight has done to a surface, for the material of robots (surface.js, worn) and that of the display models (../parts/stuff.js, wornParts).
// The marks themselves are laid down by fight/wear.js:
//   tWear   red: scratched (0.05 hair in the clear coat · 0.35 primer · 0.55 bare) · green: pressed in · blue: heat · alpha: raised
//   tStain  what others rubbed on: colour (square root, times cover) and cover
// uTile holds six views of the part along its own axes: where in the pictures they lie (offset, scale), 0 where nothing ever happened.

export const WORN_HEAD = /* glsl */`
uniform sampler2D tWear, tStain;
uniform vec4 uTile[6];
uniform float uWorn, uWearStep;
uniform vec4 uDirt;                                          // how dirty 0..1, lowest place of the machine (m), 1 for wheels, 0
vec4 gWear = vec4(0.0), gStain = vec4(0.0); vec3 gWearSlope = vec3(0.0);
// one of the six views, laid over what is there already with the weight k
void readView(int axis, vec3 P, vec3 N, float k) {
  float facing = axis == 0 ? N.x : (axis == 1 ? N.y : N.z);
  vec4 tile = uTile[axis * 2 + (facing < 0.0 ? 1 : 0)];
  if (tile.z == 0.0) return;
  vec2 p = axis == 0 ? P.yz : (axis == 1 ? P.xz : P.xy), dx = (axis == 0 ? gPX.yz : (axis == 1 ? gPX.xz : gPX.xy)) * tile.z, dy = (axis == 0 ? gPY.yz : (axis == 1 ? gPY.xz : gPY.xy)) * tile.z;
  vec2 uv = tile.xy + p * tile.zw;
  vec4 wear = textureGrad(tWear, uv, dx, dy); gWear += wear * k; gStain += textureGrad(tStain, uv, dx, dy) * k;
  // the relief: 2.6 mm at the deepest, burrs up to 0.8 mm
  float e = max(uWearStep, max(length(dx), length(dy)) * 0.8), mm = e / tile.z;
  vec4 r = textureGrad(tWear, uv + vec2(e, 0.0), dx, dy), u = textureGrad(tWear, uv + vec2(0.0, e), dx, dy); const vec4 HIGH = vec4(-0.10, -2.6, 0.0, 0.8);
  float here = dot(wear, HIGH); vec2 g = clamp(vec2(dot(r, HIGH) - here, dot(u, HIGH) - here) / mm, -1.4, 1.4) * k;
  gWearSlope += axis == 0 ? vec3(0.0, g) : (axis == 1 ? vec3(g.x, 0.0, g.y) : vec3(g, 0.0));
}
// The view the skin faces most. Where a round part turns from one view to the next both are taken, or every mark would end there in a straight line
void readWear(vec3 P, vec3 N, vec3 A) {
  int axis = A.x > A.y && A.x > A.z ? 0 : (A.y > A.z ? 1 : 2), next = axis == 0 ? (A.y > A.z ? 1 : 2) : (axis == 1 ? (A.x > A.z ? 0 : 2) : (A.x > A.y ? 0 : 1));
  float other = 0.5 - 0.5 * smoothstep(0.0, 0.26, (axis == 0 ? A.x : (axis == 1 ? A.y : A.z)) - (next == 0 ? A.x : (next == 1 ? A.y : A.z)));
  readView(axis, P, N, 1.0 - other);
  if (other > 0.0) readView(next, P, N, other);
}
`;

export const HEAT_TINT = /* glsl */`
// The colours heat leaves on bare metal, from the hot edge (0) to untouched metal (1).
vec3 heatTint(float x, float strength) {
  vec3 c = mix(vec3(0.42, 0.50, 0.62), vec3(0.20, 0.34, 0.86), smoothstep(0.0, 0.18, x));
  c = mix(c, vec3(0.42, 0.20, 0.62), smoothstep(0.22, 0.42, x));
  c = mix(c, vec3(0.86, 0.44, 0.22), smoothstep(0.42, 0.60, x));
  c = mix(c, vec3(1.02, 0.80, 0.42), smoothstep(0.58, 0.78, x));
  c = mix(c, vec3(1.0), smoothstep(0.78, 1.0, x));
  return mix(vec3(1.0), c, strength);
}
`;

// Goes at the end of surface(): P, N, A, broad, close, streak, edge, s, look, paint, fresh and tint are known there.
export const worn = (AT) => /* glsl */`
  if (uWorn > 0.5) {
    readWear(P, N, A);
    float cutIn = gWear.r * (0.86 + 0.3 * close.g), heat = clamp(gWear.b, 0.0, 1.0); bool metalBelow = metallic(look);
    if (cutIn > 0.01 || gWear.g > 0.01 || heat > 0.01 || gWear.a > 0.01) {
      vec3 bareMetal = metalBelow ? metalColour(look) : vec3(0.5);
      if (paint == 1 && !fresh) {                             // clear coat, colour, primer, metal
        float hair = smoothstep(0.03, 0.24, cutIn), primed = smoothstep(0.24, 0.36, cutIn), through = smoothstep(0.40, 0.55, cutIn);
        s.albedo = mix(s.albedo, s.albedo * 0.62 + 0.11, hair * 0.65); s.rough = mix(s.rough, 0.62, hair); s.coat *= 1.0 - hair;
        s.albedo = mix(s.albedo, vec3(0.30, 0.305, 0.30), primed * (1.0 - s.metal)); s.rough = mix(s.rough, 0.7, primed);
        vec3 below = metalBelow ? bareMetal * (0.96 + 0.2 * streak) : s.albedo * 0.5 + 0.25;
        s.albedo = mix(s.albedo, below, through); s.metal = mix(s.metal, metalBelow ? 1.0 : 0.0, through); s.rough = mix(s.rough, metalBelow ? 0.25 + 0.14 * close.r : 0.75, through); s.aniso *= 1.0 - through;
      } else if (metalBelow) {
        float k = smoothstep(paint == 2 ? 0.10 : 0.03, paint == 2 ? 0.32 : 0.42, cutIn);
        s.albedo = mix(s.albedo, bareMetal * (1.04 + 0.12 * streak), k); s.metal = mix(s.metal, 1.0, k); s.rough = mix(s.rough, 0.20 + 0.16 * close.r, k * 0.85); s.coat *= 1.0 - k; s.aniso *= 1.0 - k * 0.8;
      } else {                                                // plastic goes white and dull, rubber and foam tear, fibre shows
        float k = smoothstep(0.04, 0.55, cutIn); bool soft = look == ${AT.rubber} || look == ${AT.foam};
        vec3 raw_ = soft ? s.albedo * 0.45 + vec3(0.045) : mix(s.albedo, vec3(0.66), 0.42);
        s.albedo = mix(s.albedo, raw_, k); s.rough = mix(s.rough, 0.82, k); s.coat *= 1.0 - k; s.metal *= 1.0 - k; s.aniso *= 1.0 - k; s.glow *= 1.0 - 0.5 * k; s.slope += fine * k * (soft ? 1.2 : 0.35);
      }
      if (heat > 0.01) {                                      // bare metal goes straw, purple, blue; everything else goes brown and black
        s.albedo = mix(s.albedo, s.albedo * heatTint(1.0 - heat, 0.85), s.metal);
        float scorched = smoothstep(0.12, 0.8, heat * (0.7 + 0.6 * close.r)) * (1.0 - s.metal * 0.75); s.albedo = mix(s.albedo, vec3(0.030, 0.021, 0.015), scorched * 0.9); s.rough = mix(s.rough, 0.85, scorched); s.coat *= 1.0 - scorched;
      }
      s.slope += gWearSlope;
    }
    if (gStain.a > 0.004) {
      vec3 on = gStain.rgb / gStain.a; float k = gStain.a; on *= on;
      s.albedo = mix(s.albedo, on, k); s.metal *= 1.0 - k; s.rough = mix(s.rough, 0.66, k); s.coat *= 1.0 - k; s.aniso *= 1.0 - k; s.glow *= 1.0 - k;
    }
  }
  if (uDirt.x > 0.0) {                                        // dye and steel dust from the floor: on what rolls, and on everything low
    float up = vObj.z - uDirt.y, low = 1.0 - smoothstep(0.004, 0.085, up), lies = smoothstep(0.55, 0.95, (uFrame * N).z) * 0.35, wheel = step(0.5, uDirt.z);
    float patchy = mix(0.30 + 0.95 * smoothstep(0.25, 0.75, broad.r * 0.55 + close.g * 0.5), 0.62 + 0.5 * smoothstep(0.2, 0.8, broad.r) + 0.10 * close.g, wheel);       // foam and rubber take it evenly, panels in smears
    float k = clamp(uDirt.x * patchy * (uDirt.z > 0.5 ? 0.80 : low * 0.62 + lies), 0.0, 0.85);
    s.albedo = mix(s.albedo, uDirt.z > 0.5 ? vec3(0.070, 0.074, 0.115) : vec3(0.095, 0.098, 0.125), k); s.metal *= 1.0 - k * 0.8; s.rough = mix(s.rough, 0.88, k); s.coat *= 1.0 - k; s.glow *= 1.0 - k;
  }
`;

/*
 * The same marks on a display model. Goes into dressed() of parts/stuff.js, where P (mm in the item's frame), gN, gPX, gPY, a, c, worn, close, cloud,
 * print and s are known. Its materials say themselves what lies under their skin: worn.rgb, with worn.w = 1 when there is something. The relief
 * (gWearSlope) is added where the normal is made.
 */
export const wornParts = /* glsl */`
  if (uWorn > 0.5) {
    readWear(P, gN, abs(gN));
    float cutIn = gWear.r * (0.86 + 0.3 * close.g), heat = clamp(gWear.b, 0.0, 1.0);
    if (cutIn > 0.01 || gWear.g > 0.01 || heat > 0.01 || gWear.a > 0.01) {
      if (print) s.alpha *= 1.0 - smoothstep(0.22, 0.55, cutIn);
      if (worn.w > 0.0) {                                     // dye, paint, oxide: hair first, then what lies below
        float hair = smoothstep(0.03, 0.24, cutIn), through = smoothstep(0.26, 0.52, cutIn), shine = step(0.2, worn.r);
        s.albedo = mix(s.albedo, s.albedo * 0.62 + 0.10, hair * 0.65); s.rough = mix(s.rough, 0.6, hair); s.coat *= 1.0 - hair;
        s.albedo = mix(s.albedo, worn.rgb * (0.95 + 0.2 * close.r), through); s.metal = mix(s.metal, shine, through);
        s.rough = mix(s.rough, mix(0.7, 0.24 + 0.14 * close.r, shine), through); s.aniso *= 1.0 - through;
      } else if (a.x > 0.5) {                                 // bare metal only gets brighter where it is fresh
        float k = smoothstep(0.03, 0.42, cutIn);
        s.albedo = mix(s.albedo, s.albedo * 1.12 + 0.05, k); s.rough = mix(s.rough, 0.20 + 0.16 * close.r, k * 0.85); s.coat *= 1.0 - k; s.aniso *= 1.0 - k * 0.8;
      } else {                                                // plastic and film go white and dull, rubber and foam tear
        float k = smoothstep(0.04, 0.55, cutIn), soft = step(0.3, c.x);
        s.albedo = mix(s.albedo, mix(mix(s.albedo, vec3(0.66), 0.42), s.albedo * 0.45 + 0.045, soft), k); s.rough = mix(s.rough, 0.82, k); s.coat *= 1.0 - k; s.glow *= 1.0 - 0.5 * k;
        s.slopeT += (close.r - 0.5) * k * 0.8; s.slopeB += (close.g - 0.5) * k * 0.8;
      }
      if (heat > 0.01) {
        s.albedo = mix(s.albedo, s.albedo * heatTint(1.0 - heat, 0.85), s.metal);
        float scorched = smoothstep(0.12, 0.8, heat * (0.7 + 0.6 * close.r)) * (1.0 - s.metal * 0.75);
        s.albedo = mix(s.albedo, vec3(0.030, 0.021, 0.015), scorched * 0.9); s.rough = mix(s.rough, 0.85, scorched); s.coat *= 1.0 - scorched;
      }
    }
    if (gStain.a > 0.004) {                                   // paint, rubber, dye, soot that others left on it
      vec3 on = gStain.rgb / gStain.a; float k = gStain.a; on *= on;
      s.albedo = mix(s.albedo, on, k); s.metal *= 1.0 - k; s.rough = mix(s.rough, 0.66, k); s.coat *= 1.0 - k; s.aniso *= 1.0 - k; s.glow *= 1.0 - k; s.sheen *= 1.0 - k;
    }
  }
  if (uDirt.x > 0.0) {                                        // dye and steel dust from the floor, as in worn()
    float up = vObj.z - uDirt.y, low = 1.0 - smoothstep(0.004, 0.085, up), lies = smoothstep(0.55, 0.95, (uFrame * gN).z) * 0.35, wheel = step(0.5, uDirt.z);
    float patchy = mix(0.30 + 0.95 * smoothstep(0.25, 0.75, cloud.r * 0.55 + close.g * 0.5), 0.62 + 0.5 * smoothstep(0.2, 0.8, cloud.r) + 0.10 * close.g, wheel);
    float k = clamp(uDirt.x * patchy * (wheel > 0.5 ? 0.80 : low * 0.62 + lies), 0.0, 0.85);
    s.albedo = mix(s.albedo, wheel > 0.5 ? vec3(0.070, 0.074, 0.115) : vec3(0.095, 0.098, 0.125), k); s.metal *= 1.0 - k * 0.8; s.rough = mix(s.rough, 0.88, k); s.coat *= 1.0 - k; s.glow *= 1.0 - k;
  }
`;
