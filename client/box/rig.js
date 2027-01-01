// What lights the place, and what of it is seen: the lamps over it in three groups, a spot for each of the two, one lamp on a stand that is
// carried about, and the air, which is never quite clear and shows where light is.
//
//   const rig = new Rig(room, { key, rim }, scene)     key, rim: the two lights that throw what the lamps give together (look.js, studioLight)
//   rig.lamps(k, level)            k 0 over A, 1 over B, 2 the two rows between them. 0 … 1
//   rig.spot(side, level, at)      a lamp beside the hatch, not over it: there the lift would stand in its light. at: { x, y, z } it follows, or null
//   rig.film(level, pair, eye, cut)  a fight of mechs: the two spots are not over a machine each but stand round the pair as somebody lights a film, seen from the
//                                  lens: a warm one on the lens' side, high and to the left, that goes with the two, and a cold one from behind them, whose way through the smoke one
//                                  sees. level 0: they are the spots of the evening again
//   rig.carried(level, from, to)   [x, y, z]. level 1: 420 candela, enough to make scribed lines bright along the floor from 3 m away. 0.1 is a machine
//                                  2 to 3 m away in good light, 0.035 an edge from behind
//   rig.hall(level)                the people outside
//   rig.air                        what the lens needs to know about it: { half, lid, thick, colour }
//
// Every lamp is there from the first picture on, at level 0: one that is added later makes every material compile again, one to three seconds.
import { Color, CustomBlending, CylinderGeometry, FrontSide, Mesh, OneFactor, ShaderChunk, ShaderMaterial, SpotLight, Vector3, ZeroFactor } from 'three';
import { surfaceTextures } from '../look/textures.js';
import { ownTexts } from '../own-texts.js';
import { FILM } from '../show/lamps.js';
import { HIDDEN } from './room.js';

export const WARM = '#fff4e4', BURNS = 13;                    // the colour of the lamps, and how much brighter than white they are to look at

// A lamp that is off, or that does not reach this far, need not be worked out for every point of the picture. Most of ours are off during a fight
const LIT = { lights_fragment_begin: ShaderChunk.lights_fragment_begin.replaceAll('\t\tRE_Direct( directLight', '\t\tif ( directLight.visible ) RE_Direct( directLight') };
const SHARE = [0.27, 0.27, 0.46];                             // what each group gives of the light on the floor
const SPOT = 78, TORCH = 420;                                 // candela at level 1 in the box of 7 m
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

export class Rig {
  constructor(room, light, scene) {
    Object.assign(this, { room, light, scene });
    ownTexts(room.renderer, LIT);
    // more from the lamps and from behind, less from everywhere: in the box a machine has a light side, a dark side and an edge
    // In the yard the lamps stand alone in the night: harder light, hardly any from the sky, and no roof that keeps the smoke in
    const open = this.open = room.size > 10;
    this.full = { key: light.key.intensity * (open ? 1.45 : 1.48), rim: light.rim.intensity * (open ? 1.7 : 2.5), sky: scene.environmentIntensity * (open ? 0.50 : 0.82) };
    this.level = [1, 1, 1];
    const s = this.scale = room.size / 7, far = 14 * Math.max(1, s);
    this.spots = [0, 1].map((side) => {
      const l = this.lamp(new SpotLight('#eef1ff', 0, far, 0.37, 0.7, 2)), low = room.quality === 'low';
      l.castShadow = true;
      l.shadow.mapSize.setScalar(low ? 512 : 1024);
      Object.assign(l.shadow, { bias: -0.0004, normalBias: 0.004 * Math.max(1, s), radius: 3 });
      l.shadow.camera.near = 0.3;
      l.home = [(side ? 1 : -1) * 0.31 * room.size, -0.012 * room.size, 0];
      l.beam = this.beam();
      return l;
    });
    this.torch = this.lamp(new SpotLight('#fff0dc', 0, far, 0.62, 0.85, 2));
    this.air = { half: room.half, lid: room.lid, fall: open ? 0.60 : 0.38, thick: 0, colour: new Color(open ? '#a7a6b4' : '#8fa0cc').multiplyScalar(open ? 0.7 : 0.9) };
    for (const side of [0, 1]) this.spot(side, 0);
    for (const k of [0, 1, 2]) this.lamps(k, 1);
    this.hall(1);
  }

  lamp(l) { this.scene.add(l, l.target); return l; }

  lamps(k, level) {
    this.level[k] = level;
    const { key, rim } = this.light, { full, room } = this, sum = this.level.reduce((a, x, n) => a + x * SHARE[n], 0);
    key.intensity = full.key * sum;
    rim.intensity = full.rim * sum;
    this.scene.environmentIntensity = full.sky * (0.026 + 0.974 * sum);
    room.glows[k].color.set(WARM).multiplyScalar(0.025 + BURNS * level);
    this.haze();
  }

  // There is always a little smoke in a hall where things burn, and it takes the light of the lamps
  haze() { this.air.thick = (this.open ? (this.filmed ? 0.46 : 0.22) : 1) * (0.003 + 0.013 * this.level.reduce((a, x, n) => a + x * SHARE[n], 0) + 0.004 * this.spots.reduce((a, l) => a + (l.level ?? 0), 0)); }

  spot(side, level, at = null) {
    const l = this.spots[side], { room, scale: s } = this, up = at?.z ?? 0, to = at ? [at.x, at.y, up * (1 - clamp((up - room.lid * 0.72) / (room.lid * 0.28)))] : l.home, way = to[0] > 0 ? -1 : 1, lim = room.half - 0.35 * s;
    l.level = level;
    l.intensity = SPOT * level * s * s;
    // on its square until the machine is under the roof: the lamp itself hangs there. Hung a bit towards the middle and the front, close under the roof
    l.position.set(clamp(to[0] + way * 1.15 * s, -lim, lim), clamp(to[1] - 1.47 * s, -lim, lim), room.high ? Math.min(room.lid - 0.1, 2.9 * s) : 2.9 * s);
    l.target.position.set(to[0], to[1], Math.max(0, to[2] - 0.05));
    l.shadow.autoUpdate = level > 0;                         // its map is drawn once in any case, or it would be made in the middle of the show
    if (!l.shadow.map) l.shadow.needsUpdate = true;
    l.beam.show(l, level);
    if (this.air) this.haze();
  }

  // hand: -1 or 1, the side of the lens on which the key hangs. pair: [x, y, z] the middle of the two. eye: where the lens stands. In one shot the lamps stay where they are and only turn after the two; with the next one they stand
  // somewhere else, as on any set, and that in the same picture as the cut: the arena calls this when the camera has its place
  film(level, pair, eye, cut, hand = -1) {
    if (!level) { if (this.filmed) { this.filmed = null; for (const l of this.spots) { l.color.set('#eef1ff'); l.angle = 0.37; } } return; } const { room } = this, lim = room.half - 0.4, turn = Math.atan2(eye.y - pair[1], eye.x - pair[0]);
    if (cut || !this.filmed) { const old = this.filmed; this.filmed = FILM[this.open ? 'yard' : 'box'].map((k, n) => { const s = n ? -hand : hand, a = turn + s * k.turn, at = (b) => [clamp(pair[0] + Math.cos(b) * k.far, -lim, lim), clamp(pair[1] + Math.sin(b) * k.far, -lim, lim)]; return { k, from: [...at(a), k.up] }; }); this.filmed.odd = old?.odd ?? 0; }
    this.filmed.odd ^= 1; this.spots.forEach((l, n) => {
      const { k, from } = this.filmed[n]; l.level = k.level * level; l.color.set(k.colour); l.angle = k.angle; l.intensity = SPOT * l.level * this.scale * this.scale; l.position.fromArray(from); l.target.position.set(pair[0], pair[1], pair[2]);
      l.shadow.autoUpdate = false; l.shadow.needsUpdate ||= cut || this.filmed.odd === n;      // one of the two shadows in every picture: nobody sees which
      l.beam.show(l, k.beam * level);
    }); this.haze();
  }

  carried(level, from = [0, 0, 1], to = [0, 0, 0]) {
    const l = this.torch;
    l.position.fromArray(from);
    l.target.position.fromArray(to);
    l.intensity = level * TORCH;
  }

  // The people of the yard stand three times as far off, and what the floor throws at them has to reach that far
  hall(level) { this.room.people.uLight.value = level * (this.open ? 2.4 : 1); }

  // The way of a spot through the air: brightest under the lamp, soft at its sides, uneven like smoke
  beam() {
    const m = new ShaderMaterial({
      uniforms: { uLevel: { value: 0 }, uTime: this.room.clock, tNoise: { value: surfaceTextures().noise } }, transparent: true, depthWrite: false, side: FrontSide,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
      vertexShader: 'varying vec3 vN, vV, vP; varying float vAlong; void main() { vAlong = 0.5 - position.y; vP = (modelMatrix * vec4(position, 1.0)).xyz; vec4 v = viewMatrix * vec4(vP, 1.0); vV = -v.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * v; }',
      fragmentShader: `varying vec3 vN, vV, vP; varying float vAlong; uniform float uLevel, uTime; uniform sampler2D tNoise;
        void main() {
          float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.2), smoke = texture2D(tNoise, vP.xz * 0.16 + vec2(uTime * 0.006, uTime * 0.011)).r * 0.6 + texture2D(tNoise, vP.yz * 0.37 - uTime * 0.013).g * 0.5;
          float k = uLevel * edge * (0.35 + smoke) * mix(1.0, 0.16, smoothstep(0.0, 0.8, vAlong)) * (1.0 - smoothstep(0.82, 1.0, vAlong)) * smoothstep(0.0, 0.05, vAlong) * smoothstep(0.2, 0.9, length(vV));
          gl_FragColor = vec4(vec3(0.72, 0.80, 1.0) * k * 0.085, 0.0);
        }`,
    });
    const mesh = new Mesh(this.room.keep(new CylinderGeometry(0.05, 1, 1, 40, 1, true)), this.room.keep(m)), a = new Vector3(), up = new Vector3(0, 1, 0);
    mesh.layers.set(HIDDEN);                                  // the floor does not show it
    mesh.renderOrder = 6;
    mesh.frustumCulled = false;
    mesh.show = (l, level) => {
      m.uniforms.uLevel.value = level;
      mesh.visible = level > 0.002;
      a.subVectors(l.position, l.target.position);
      const long = a.length();
      mesh.position.copy(l.target.position).addScaledVector(a, 0.5);
      mesh.quaternion.setFromUnitVectors(up, a.normalize());
      mesh.scale.set(long * Math.tan(0.32), long, long * Math.tan(0.32));
    };
    this.room.group.add(mesh);
    return mesh;
  }

  dispose() { for (const l of [...this.spots, this.torch]) { l.shadow?.dispose?.(); l.dispose(); l.target.removeFromParent(); l.removeFromParent(); } }
}
