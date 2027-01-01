// FOR TRYING OUT ONLY. Two real mechs out of a recording (r3/show-pilot/record.mjs) in the place of sparring.js: what they were told, and where
// their pieces really were. /pilot.html?tape=/strip/tape/fight.json
import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';

const between = (a, b, k) => {
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * k;
  if (Array.isArray(a)) return a.map((x, i) => between(x, b?.[i], k)); if (!a || typeof a !== 'object') return a;
  const o = {}; for (const n in a) o[n] = between(a[n], b?.[n], k); return o;
};
const V = (p) => new Vector3(...(p ?? [0, 0, 0])), _p = new Vector3(), _q = new Quaternion();
const METAL = { al6061: '#aab0b4', al7075: '#9da4aa', steel4130: '#6d747a', mild: '#747a7e', s355: '#6d7478', stainless: '#b4b8ba', ti6al4v: '#8f9296', copper: '#b5714a', brass: '#c9a04a' };

export class Taped {
  static async read(url, o) { const d = await (await fetch(url)).json(); return new Taped(d, o); }

  constructor(d, { onEvent = () => {}, events = [] } = {}) {
    Object.assign(this, { d, t: 0, onEvent, log: d.said, length: d.frames.length / 60 });
    // the shoulders are written in the frame of the drawing, the hands in that of the hips on the floor: brought together here (r3/plan/asks.md)
    this.facts = d.facts.map((f) => ({ ...f, hands: Object.fromEntries(Object.entries(f.hands ?? {}).map(([n, h]) => [n, { ...h, shoulder: [h.shoulder[0] - (f.hipsAt?.[0] ?? 0), h.shoulder[1], h.shoulder[2] - (f.floor ?? 0)] }])) }));
    this.a = this.one(0); this.b = this.one(1); this.queue = [[0.6, () => onEvent('both', { e: 'mood', name: 'fight' })], ...events].sort((p, q) => p[0] - q[0]); this.set();
  }

  one(k) { return { k, base: { x: 0, y: 0, yaw: 0 }, doll: { p: { chest: V(), base: V(), handL: V(), handR: V() } }, pose: this.d.told[k][0][1].pose }; }

  step(dt) { this.t += dt; while (this.queue[0]?.[0] <= this.t) this.queue.shift()[1](); this.set(); }

  set() {
    const { d } = this, f = Math.min(d.frames.length - 1.001, this.t * 60), i = Math.floor(f), u = f - i;
    for (const m of [this.a, this.b]) {
      const rows = d.told[m.k], j = Math.min(rows.length - 2, Math.floor(f / 2)); m.pose = between(rows[j][1].pose, rows[j + 1][1].pose, (f - rows[j][0]) / 2);
      const now = d.parts[m.k][i], next = d.parts[m.k][i + 1], at = (n) => { const q = d.HOW.indexOf(n); return now[q] && next[q] ? V(now[q]).lerp(V(next[q]), u) : null; };
      for (const n of ['chest', 'handL', 'handR', 'hips']) m.doll.p[n] = at(n) ?? m.doll.p[n]; m.doll.p.base.copy(m.doll.p.hips).setZ(0); m.base.yaw = m.pose.yaw ?? 0;
    }
  }
  // how the trunk (link 0) of mech k is turned just now: what pilot.leans() wants to have
  trunk(k) { const { frames } = this.d, a = frames[Math.floor(Math.min(frames.length - 1, this.t * 60))][k]; return a.slice(4, 8); }
}

/** The real pieces of one of them, each where the engine had it. */
export class TapedMachine {
  constructor(parent, spar, k, colour) {
    this.spar = spar; this.k = k; this.group = new Group(); parent.add(this.group); this.links = new Map(); const skins = new Map();
    const skin = (s) => { const c = s.colour ?? METAL[s.material] ?? (/^(pla|petg|abs|nylon|tpu)/.test(s.material ?? '') ? colour : /rubber/.test(s.material ?? '') ? '#22201e' : s.kind === 'part' ? '#8d9296' : '#2f3437'), metal = METAL[s.material] ? 0.85 : 0.1, key = `${c}${metal}`; if (!skins.has(key)) skins.set(key, new MeshStandardMaterial({ color: new Color(c), metalness: metal, roughness: metal > 0.5 ? 0.42 : 0.6, flatShading: true })); return skins.get(key); };
    for (const s of spar.d.shapes.filter((x) => x.of === k)) {
      if (!this.links.has(s.link)) { const g = new Group(); this.group.add(g); this.links.set(s.link, g); }
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(s.v), 3)); g.setIndex(s.i); g.computeVertexNormals();
      const m = new Mesh(g, skin(s)); m.castShadow = m.receiveShadow = true; this.links.get(s.link).add(m);
    }
    this.update();
  }

  update() {
    const { frames } = this.spar.d, f = Math.min(frames.length - 1.001, this.spar.t * 60), i = Math.floor(f), u = f - i, a = frames[i][this.k], b = frames[i + 1][this.k];
    for (let n = 0; n < a.length; n += 8) {
      const g = this.links.get(a[n]); if (!g) continue; const same = b[n] === a[n] ? b : a;
      g.position.set(a[n + 1], a[n + 2], a[n + 3]).lerp(_p.set(same[n + 1], same[n + 2], same[n + 3]), u); g.quaternion.set(a[n + 4], a[n + 5], a[n + 6], a[n + 7]).slerp(_q.set(same[n + 4], same[n + 5], same[n + 6], same[n + 7]), u);
    }
  }
}
