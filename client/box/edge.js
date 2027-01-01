// A line of light along the upper edge of the kick plates: ten short pieces from the corners to the middle, on the half of A in the colour of A, on that
// of B in the colour of B. It says who came from where, it is mirrored in the floor, and it is the clock of the referee, so that nobody has to
// read anything:
//
//   edge.count(side, n)     one of them is being counted: with every number one piece of that half goes out, from the middle to the corners. n 0: it is up again
//   edge.quiet(left, of)    nothing has landed for a long time: both halves turn white and burn down together, second by second, until the judges decide. null: over
//   edge.on(k)              0 dark (before the lamps go on) … 1
//   edge.step(real)
//   edge.shine              the light of both halves, for the plates under it
import { BoxGeometry, BufferAttribute, Color, Mesh, ShaderMaterial, Vector2 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PIECES = 10, WHITE = new Color('#fff1da');

export class Edge {
  constructor(room, colours) {
    const { half: h, size } = room, s = size / 7, long = h / PIECES, gap = 0.028 * s, thick = 0.010 * Math.sqrt(s), z = room.kick + 0.030, pieces = [];
    const put = (x, y, turned, side, step) => {
      const g = new BoxGeometry(turned ? thick * 1.3 : long - gap, turned ? long - gap : thick * 1.3, thick).translate(x, y, z), n = g.attributes.position.count, a = new Float32Array(n * 2);
      for (let k = 0; k < n; k++) a.set([side, step], k * 2);
      g.setAttribute('aWhich', new BufferAttribute(a, 2));
      g.deleteAttribute('uv');
      pieces.push(g);
    };
    for (let k = 0; k < PIECES; k++) for (const s_ of [-1, 1]) {
      const from = h - (k + 0.5) * long;
      for (const w of [-1, 1]) { put(s_ * from, w * (h + 0.004), false, s_ < 0 ? 0 : 1, k); put(s_ * (h + 0.004), w * from, true, s_ < 0 ? 0 : 1, k); }
    }
    this.now = [PIECES, PIECES];                              // how many burn, and how brightly
    this.goal = [PIECES, PIECES];
    this.power = [0, 0];
    this.want = [0, 0];
    this.u = { uLit: { value: new Vector2(PIECES, PIECES) }, uPower: { value: new Vector2() }, uWhite: { value: 0 }, uColour: { value: colours.map((c) => fit(c)) }, uPlain: { value: WHITE } };
    const m = room.keep(new ShaderMaterial({ uniforms: this.u,
      vertexShader: 'attribute vec2 aWhich; varying vec2 vWhich; varying vec3 vN; void main() { vWhich = aWhich; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vWhich; varying vec3 vN; uniform vec2 uLit, uPower; uniform float uWhite; uniform vec3 uColour[2], uPlain;
        void main() {
          bool b = vWhich.x > 0.5; float lit = b ? uLit.y : uLit.x, on = clamp(lit - vWhich.y, 0.0, 1.0) * (b ? uPower.y : uPower.x);
          vec3 c = mix(b ? uColour[1] : uColour[0], uPlain, uWhite); gl_FragColor = vec4(c * (0.015 + on) + vec3(0.004), 1.0);
        }` }));
    this.mesh = new Mesh(room.keep(mergeGeometries(pieces)), m);
    room.group.add(this.mesh);
    this.shine = [new Color(0, 0, 0), new Color(0, 0, 0)];      // what falls on the plates below it
    this.base = 0;
    this.white = 0;
    this.clear();
  }

  on(k) { this.base = k; }
  count(side, n) { this.counted[side] = n > 0 ? n : 0; }
  quiet(left, of = PIECES) { this.wait = left === null ? null : { left, of }; }
  clear() { this.counted = [0, 0]; this.wait = null; }

  // left goes down by itself between two words of the referee
  step(real, tape = real) {
    const { counted, wait } = this, some = counted[0] || counted[1];
    if (wait) wait.left = Math.max(0, wait.left - tape);
    for (const side of [0, 1]) {
      const is = counted[side] > 0;
      this.goal[side] = is ? PIECES - counted[side] : wait ? (PIECES * wait.left) / wait.of : PIECES;
      this.want[side] = this.base * (is ? 3.2 : some ? 0.25 : wait ? 1.5 : 0.62);
      this.now[side] += (this.goal[side] - this.now[side]) * Math.min(1, real * (wait ? 30 : 14));
      this.power[side] += (this.want[side] - this.power[side]) * Math.min(1, real * 9);
    }
    this.white += ((wait ? 1 : 0) - this.white) * Math.min(1, real * 6);
    this.u.uLit.value.fromArray(this.now);
    this.u.uPower.value.fromArray(this.power);
    this.u.uWhite.value = this.white;
    for (const side of [0, 1]) this.shine[side].copy(this.u.uColour.value[side]).lerp(WHITE, this.white).multiplyScalar((this.power[side] * this.now[side]) / PIECES);
  }
}

// A colour as light: a dark one would hardly shine, a grey one is a white lamp
function fit(hex) {
  const c = new Color(hex), hsl = c.getHSL({});
  c.setHSL(hsl.h, Math.min(1, hsl.s * 1.15), Math.max(0.42, Math.min(0.62, hsl.l)));
  return c;
}
