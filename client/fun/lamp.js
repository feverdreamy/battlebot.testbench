// Light from looks. A robot may wear two hundred lamps; a scene can afford four real ones. So:
//   the lamp itself     shines by its material (channel of the robot, material.js)
//   its glow            one soft card for each, all robots in one draw call. Faint: it is what the eye does with a small bright thing
//   its light           the four strongest groups of lamps in the scene get a real light each, the others none. Three of them are half
//                       lights that shine away from what they sit on (nothing here has the money for shadows, and a lamp under
//                       the belly must not light the lid), one shines all round, for beacons and candles
//
//   const light = new Light(scene, { real: 4 });      one for the scene, before materials are compiled
//   light.add(owner, group) / light.remove(owner)     group: { node, at: [x, y, z] m, out, lamps: [{ at, out, colour, power, size, channel, spread }] }
//   light.update(camera)                               once a frame, when everything stands where it stands
//   play(word, value, t, state) → { level, colour, … } what a lamp does when it is told "pulse"
import {
  AdditiveBlending, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, Mesh, PointLight,
  ShaderMaterial, SpotLight, Vector3
} from 'three';

const { PI, exp, floor, max, min, sin } = Math;
const CARDS = 640, v = new Vector3(), n = new Vector3(), c = new Color();

const VERTEX = /* glsl */`
attribute vec3 aAt, aOut, aGlow; attribute vec2 aHow; varying vec2 vC; varying vec3 vGlow;
void main() {
  vec4 at = viewMatrix * vec4(aAt, 1.0); vec3 eye = normalize(-at.xyz), out_ = normalize((viewMatrix * vec4(aOut, 0.0)).xyz);
  float face = dot(eye, out_), seen = aHow.y > 3.0 ? 1.0
    : smoothstep(cos(min(3.1, aHow.y * 0.5 + 0.35)), 1.0, face) * 0.85 + 0.15 * step(0.0, face);
  float near = -at.z, size = aHow.x * (1.0 + 0.25 * near); at.xyz += eye * min(aHow.x * 0.35, 0.012);
  vC = position.xy;
  vGlow = aGlow * seen;
  at.xy += position.xy * size;
  gl_Position = projectionMatrix * at;
  if (seen <= 0.001 || dot(aGlow, vec3(1.0)) <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const FRAGMENT = /* glsl */`
varying vec2 vC; varying vec3 vGlow;
void main() {
  float d = length(vC);
  if (d > 1.0) discard;
  float soft = (1.0 - d) * (1.0 - d), core = exp(-d * d * 26.0);
  gl_FragColor = vec4(vGlow * (soft * 0.22 + core * 0.5), 0.0);   // 0: what lies behind keeps its own alpha, by which box/post.js knows the hall and softens it. With 1 the hall stood hard and dark inside the card
}`;

export class Light {
  constructor(scene, { real = 3, round = 1 } = {}) {
    this.scene = scene; this.groups = new Map(); this.list = [];
    this.real = Array.from({ length: real + round }, (_, k) => {
      const l = k < real ? new SpotLight('#ffffff', 0, 1.6, 1.42, 0.85, 2) : new PointLight('#ffffff', 0, 1.6, 2);
      l.userData.look = true;
      scene.add(l);
      if (l.target) scene.add(l.target);
      return { light: l, round: k >= real, owner: null };
    });
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [name, size] of [['aAt', 3], ['aOut', 3], ['aGlow', 3], ['aHow', 2]]) {
      const a = new InstancedBufferAttribute(new Float32Array(CARDS * size), size);
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(name, a);
    }
    this.cards = new Mesh(
      g,
      new ShaderMaterial(
        { vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, blending: AdditiveBlending, premultipliedAlpha: true }
      )
    );
    this.cards.frustumCulled = false;
    this.cards.renderOrder = 8;
    this.cards.name = 'glow';
    scene.add(this.cards);
  }
  add(owner, group) {
    if (!this.groups.has(owner)) this.groups.set(owner, []);
    this.groups.get(owner).push(group);
    this.list = [...this.groups.values()].flat();
    return group;
  }
  drop(owner, group) {
    const own = this.groups.get(owner);
    if (own) this.groups.set(owner, own.filter((g) => g !== group));
    this.list = [...this.groups.values()].flat();
  }
  remove(owner) {
    this.groups.delete(owner);
    this.list = [...this.groups.values()].flat();
    for (const r of this.real) if (r.owner?.owner === owner) r.owner = null;
  }

  update() {
    const { aAt, aOut, aGlow, aHow } = this.cards.geometry.attributes; let k = 0;
    for (const group of this.list) {
      group.now = 0; if (!group.node.parent || !group.lights || group.owner?.hidden) continue;
      const m = group.node.matrixWorld;
      for (const lamp of group.lamps) {
        const on = group.lights.lamps[lamp.channel], level = on.w * lamp.power;
        group.now += level;
        if (level < 0.004 || !lamp.card || k >= CARDS) continue;
        v.fromArray(lamp.at).applyMatrix4(m);
        n.fromArray(lamp.out).transformDirection(m);
        c.set(lamp.colour);
        const glow = min(3.2, 1.1 * level ** 0.6);
        aAt.setXYZ(k, v.x, v.y, v.z);
        aOut.setXYZ(k, n.x, n.y, n.z);
        aGlow.setXYZ(k, c.r * on.x * glow, c.g * on.y * glow, c.b * on.z * glow);
        aHow.setXY(k, (lamp.size / 1000) * 2.6 + 0.012 * min(2, level ** 0.5), lamp.spread * (PI / 180));
        k++;
      }
    }
    this.cards.geometry.instanceCount = k;
    if (k) for (const a of [aAt, aOut, aGlow, aHow]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, k * a.itemSize);
      a.needsUpdate = true;
    }
    this.share();
  }

  // The strongest groups keep their real light until another one is clearly stronger: lights that jump are worse than lights that
  // are missing
  share() {
    for (const round of [false, true]) {
      const lights = this.real.filter((r) => r.round === round),
        groups = this.list.filter((g) => (g.lamps[0].spread > 200) === round);
      const want = groups.filter((g) => g.now > 0.02).sort(
        (a, b) => b.now * (b.held ? 1.4 : 1) - a.now * (a.held ? 1.4 : 1)
      ).slice(0, lights.length);
      for (const g of groups) g.held = want.includes(g);
      for (const r of lights) if (r.owner && !want.includes(r.owner)) r.owner = null;
      for (const g of want) if (!lights.some((r) => r.owner === g)) {
        const free = lights.find((r) => !r.owner);
        if (free) free.owner = g;
      }
    }
    for (const r of this.real) {
      const g = r.owner; if (!g || !g.node.parent) { r.light.intensity = 0; continue; }
      let [red, green, blue, sum] = [0, 0, 0, 0];
      for (const lamp of g.lamps) {
        const on = g.lights.lamps[lamp.channel], w = on.w * lamp.power;
        c.set(lamp.colour);
        red += c.r * on.x * w;
        green += c.g * on.y * w;
        blue += c.b * on.z * w;
        sum += w;
      }
      v.fromArray(g.at).applyMatrix4(g.node.matrixWorld);
      r.light.position.copy(v);
      r.light.color.setRGB(red / (sum || 1), green / (sum || 1), blue / (sum || 1));
      r.light.intensity = 0.13 * sum ** 0.8;
      r.light.distance = min(3, 0.6 + sum * 0.3);
      if (r.light.target) {
        n.fromArray(g.out).transformDirection(g.node.matrixWorld);
        r.light.target.position.copy(v).add(n);
        r.light.target.updateMatrixWorld();
      }
    }
  }
  dispose() {
    for (const r of this.real) { this.scene.remove(r.light); if (r.light.target) this.scene.remove(r.light.target); }
    this.scene.remove(this.cards);
    this.cards.geometry.dispose();
    this.cards.material.dispose();
  }
}

/** Lamps of one look in handfuls that are close together: each may become one real light */
export function handfuls(lamps, reach = 0.16) {
  const out = [];
  for (const lamp of lamps) {
    const home = out.find((g) => g.moves === lamp.moves && Math.hypot(...g.at.map((x, k) => x - lamp.at[k])) < reach);
    if (home) { home.lamps.push(lamp); } else out.push({ at: [...lamp.at], out: lamp.out, moves: lamp.moves, lamps: [lamp] });
  }
  // the light stands a little in front of the lamps, or it would sit inside what they are fixed to. Under the belly there is
  // no room for that: there it stands higher and shines down through the plate, which is why it reaches further than the wheels
  for (const g of out) {
    const N = g.lamps.length, mid = [0, 1, 2].map((k) => g.lamps.reduce((s, l) => s + l.at[k], 0) / N),
      way = [0, 1, 2].map((k) => g.lamps.reduce((s, l) => s + l.out[k], 0) / N);
    const off = way[2] < -0.6 ? -0.07 : 0.03;
    g.at = mid.map((x, k) => x + way[k] * off);
  }
  return out;
}

const HUES = (t) => { const f = (k) => min(1, max(0, Math.abs(((t * 6 + k) % 6) - 3) - 1)); return [f(0), f(4), f(2)]; };
/** What a lamp of a look does. word: what the program said last. phase: 0..1 for one of several names (chase). ctx: { t, speed, volts, brake } */
export function play(word, phase, t, { speed = 0 } = {}) {
  if (typeof word === 'number') return { level: min(1, max(0, word)) };
  const base = String(word ?? 'on'), wave = 0.5 + 0.5 * sin(t * 2 * PI);
  switch (base) {
    case 'off': return { level: 0 };
    case 'dim': return { level: 0.25 };
    case 'blink': return { level: t * 1.6 % 1 < 0.5 ? 1 : 0 };
    case 'flash': return { level: ((t * 1.1 + (phase >= 0.5 ? 0.5 : 0)) % 1) < 0.42 && (t * 13) % 1 < 0.6 ? 1.3 : 0 };
    case 'pulse': return { level: 0.12 + 0.88 * (0.5 - 0.5 * Math.cos(t * PI * 0.9)) ** 1.6 };
    case 'chase': return { level: 0.06 + 0.94 * max(0, 1 - 3 * (((t * 1.4 - phase) % 1) + 1) % 1) };
    case 'rainbow': return { level: 1, rgb: HUES((((t * 0.18 - phase) % 1) + 1) % 1) };
    case 'flicker': {
      const k = floor(t * 14 + phase * 7),
      h = (sin(k * 127.1 + phase * 311) * 43758.5453) % 1; return { level: 0.45 + 0.55 * Math.abs(h) * (0.8 + 0.2 * wave) };
    }
    // lamps that live by themselves (index.js: habit)
    case 'candle': return { level: 0.78 + 0.13 * sin(t * 11 + phase * 40) * sin(t * 7.3 + phase * 9) + 0.09 * sin(t * 23 + phase * 17) };
    case 'breathe': return { level: 0.72 + 0.28 * sin(t * 1.7 + phase * 6.28) };
    case 'twinkle': return { level: 0.35 + 0.65 * (0.5 + 0.5 * sin(t * (1.1 + phase) + phase * 40)) ** 1.5 };
    case 'arc': {
      const k = floor(t * 17 + phase * 31), h = Math.abs(sin(k * 91.7 + phase * 517) * 43758.5453) % 1;
      return { level: h < 0.14 ? 0.1 : 0.55 + 0.6 * h };
    }
    case 'scan': case 'fast': {
      const x = (t * (base === 'fast' ? 1.5 : 0.62)) % 1, at = x < 0.5 ? x * 2 : 2 - x * 2, back = x < 0.5 ? at - phase * 1.14 : phase * 1.14 - at;
      return { level: back < 0 ? max(0, 1 + back * 11) : exp(-back * 5.5) };
    }
    case 'speed': return { level: 0.15 + 0.85 * speed, mix: speed };
    case 'heart': return { level: 0.15 + 0.85 * exp(-(((t * 1.15) % 1) * 7)) + 0.5 * exp(-((((t * 1.15 + 0.78) % 1)) * 9)) };
    default: return { level: 1 };
  }
}
