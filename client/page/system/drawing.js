// A machine as a technical drawing, made from the same shapes as the machine itself.
//
//   const d = new Drawing(items)            items: [{ id, v: Float32Array (mm), i: indexes, lines?: [[x,y,z],…] }]
//   d.object                                a three.js object in metres; put it where the real machine is
//   d.look(id, { alpha, weight, fill, red, dash, away, size })     how one part is drawn; it glides there with tick()
//   d.cut(axis, at, side = 1)               opens it: everything beyond `at` (mm), or before it with side -1, on that axis is left out, cut faces are hatched
//   d.drawn = 0..1                          how much of every line has been drawn yet
//
// Every edge of every part is one instance: two ends and the directions of the two faces that meet there. The graphics card then
// decides for every picture which edges are outlines (thick), which are corners (thin) and which are only the facets of something
// round (not drawn), so that a turning wheel keeps a clean outline and all lines keep their width in pixels.
import * as THREE from 'three';

// Where the sheet lies, for everything that is only to be seen on it. off(): how far outside of it a pixel is
export const SHEET = /* glsl */`
  uniform vec4 uSheet; uniform vec3 uBend; uniform vec2 uSize;
  float off(vec2 p) {
    float tall = clamp((p.y - uSheet.y) / max(1.0, uSheet.w - uSheet.y), 0.0, 1.0), wide = clamp((p.x - uSheet.x) / max(1.0, uSheet.z - uSheet.x), 0.0, 1.0);
    float left = uSheet.x + uBend.x * sin(3.14159 * tall), top = uSheet.y + uBend.y * sin(3.14159 * wide), foot = uSheet.w + uBend.z * sin(3.14159 * wide);
    vec2 d = vec2(max(left - p.x, p.x - uSheet.z), max(top - p.y, p.y - foot));
    return max(d.x, d.y) < 0.0 ? max(d.x, d.y) : length(max(d, 0.0));
  }`;

const ROWS = 5; // of the table with the state of every part, one column for each
const CORNER = Math.cos((27 * Math.PI) / 180); // two faces that meet more sharply than this make a corner worth a line

const PLACE = /* glsl */`
  uniform sampler2D uItems;
  vec4 row(float item, int k) { return texelFetch(uItems, ivec2(int(item + 0.5), k), 0); }
  vec3 turned(vec4 q, vec3 p) { return p + 2.0 * cross(q.xyz, cross(q.xyz, p) + q.w * p); }
  vec3 placed(float item, vec3 p) {
    vec4 away = row(item, 0), mid = row(item, 1), q = row(item, 3), at = row(item, 4);
    p = at.xyz + turned(q, p - at.xyz);
    return mid.xyz + (p - mid.xyz) * mid.w + away.xyz;
  }`;

const LINES = {
  vertexShader: /* glsl */`
    attribute vec3 aFrom, aTo; attribute vec4 aFaceA, aFaceB; attribute float aItem;
    uniform vec2 uSize; uniform vec2 uWidth; uniform float uDrawn, uGrow, uNear, uCutOn; uniform vec3 uFlow;
    varying float vAcross, vHalf, vAlong, vAlpha, vRed, vDash; varying vec3 vAt;
    ${PLACE}
    void main() {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vec4 look = row(aItem, 2), away = row(aItem, 0), q = row(aItem, 3);
      vAlpha = away.w; vRed = look.y; vDash = look.z;
      if (vAlpha < 0.004) return;
      vec3 a = placed(aItem, aFrom), b = placed(aItem, aTo);
      vec4 ea = modelViewMatrix * vec4(a, 1.0), eb = modelViewMatrix * vec4(b, 1.0);
      bool sharp = aFaceA.w > 0.5, always = aFaceA.w < -0.5; float weight = 0.0;
      if (!always) {
        vec3 na = normalMatrix * turned(q, aFaceA.xyz), nb = normalMatrix * turned(q, aFaceB.xyz);
        float fa = dot(na, -ea.xyz), fb = dot(nb, -ea.xyz);
        bool outline = fa * fb <= 0.0;
        if (!sharp && !outline) return;
        if (uCutOn < 0.5 && fa < 0.0 && fb < 0.0) return;
        weight = outline ? 1.0 : 0.0;
      } else weight = aFaceB.w * 0.5 + 0.5;
      // Lines start at different moments, one end of the machine before the other
      float when = dot(aFrom, uFlow) * 0.5 + 0.5, k = clamp((uDrawn * 1.5 - when) * 2.0, 0.0, 1.0);
      if (k <= 0.0) return;
      eb = mix(ea, eb, k);
      vec4 ca = projectionMatrix * ea, cb = projectionMatrix * eb;
      if (ca.w < uNear || cb.w < uNear) return;
      vec2 sa = ca.xy / ca.w * uSize * 0.5, sb = cb.xy / cb.w * uSize * 0.5, way = sb - sa;
      float len = length(way); way = len > 0.001 ? way / len : vec2(1.0, 0.0);
      float wide = mix(uWidth.x, uWidth.y, weight) * look.x; vHalf = wide * 0.5;
      vec2 side = vec2(-way.y, way.x), at = position.x < 0.5 ? sa : sb; float end = position.x < 0.5 ? -1.0 : 1.0;
      float pad = vHalf + 1.0;
      at += side * position.y * pad + way * end * vHalf * 0.8; vAcross = position.y * pad;
      vAlong = dot(at, abs(way.x) > abs(way.y) ? way * sign(way.x) : way * sign(way.y)); vAt = position.x < 0.5 ? a : mix(a, b, k);
      vec4 c = position.x < 0.5 ? ca : cb;
      gl_Position = vec4(at / (uSize * 0.5) * c.w, c.z - 0.00006 * c.w, c.w);
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 uInk, uRed; uniform float uAlpha, uHidden, uScale, uVeil, uFoot; uniform vec4 uCalm, uCut; uniform float uCutOn, uFree;
    varying float vAcross, vHalf, vAlong, vAlpha, vRed, vDash; varying vec3 vAt;
    ${SHEET}
    void main() {
      if (uCutOn > 0.5 && dot(vAt, uCut.xyz) > uCut.w + 0.02) discard;
      float y = uSize.y - gl_FragCoord.y;
      if (uFree < 0.5 && off(vec2(gl_FragCoord.x, y)) > 0.0) discard;
      float a = (1.0 - smoothstep(vHalf - 0.5, vHalf + 0.5, abs(vAcross))) * min(1.0, vHalf * 2.0);
      if (vDash > 0.5 || uHidden > 0.5) a *= step(fract(vAlong / (9.0 * uScale)), 0.58);
      // It steps back where there is something to read: the column on the right, the heading, the words along the bottom
      vec2 soft = 36.0 * uScale * vec2(1.0), at = vec2(gl_FragCoord.x, y), in_ = smoothstep(uCalm.xy - soft, uCalm.xy, at) * (1.0 - smoothstep(uCalm.zw, uCalm.zw + soft, at));
      a *= mix(1.0, 0.1, smoothstep(uVeil - 110.0 * uScale, uVeil, at.x)) * mix(1.0, 0.16, in_.x * in_.y) * mix(1.0, 0.16, smoothstep(uFoot - soft.y, uFoot, y));
      a *= vAlpha * uAlpha;
      if (a < 0.01) discard;
      gl_FragColor = vec4(mix(uInk, uRed, vRed) * a, a);
    }`,
};

const FACES = {
  vertexShader: /* glsl */`
    attribute float aItem; varying vec3 vAt, vEye; varying float vItem, vAlpha; ${PLACE}
    void main() {
      vItem = aItem; vAlpha = row(aItem, 0).w; vAt = placed(aItem, position);
      vec4 e = modelViewMatrix * vec4(vAt, 1.0); vEye = e.xyz; gl_Position = projectionMatrix * e;
      if (vAlpha < 0.3 || row(aItem, 4).w > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);          // what is only hinted at hides nothing, nor does glass
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 uInk, uRed, uGround; uniform vec4 uCut; uniform float uCutOn, uAlpha, uPick, uDrawn, uFree; uniform float uScale; varying vec3 vAt, vEye; varying float vItem, vAlpha;
    ${PLACE} ${SHEET}
    void main() {
      if (uCutOn > 0.5 && dot(vAt, uCut.xyz) > uCut.w) discard;
      if (uPick > 0.5) { float n = floor(vItem + 1.5); gl_FragColor = vec4(mod(n, 256.0) / 255.0, floor(n / 256.0) / 255.0, 0.0, 1.0); return; }
      float y = uSize.y - gl_FragCoord.y;
      if (uFree < 0.5 && off(vec2(gl_FragCoord.x, y)) > 0.0) discard;
      vec4 look = row(vItem, 2); vec3 n = normalize(cross(dFdx(vEye), dFdy(vEye)));
      float light = clamp(dot(n, normalize(vec3(-0.45, 0.75, 0.5))), 0.0, 1.0), a = look.w * (0.25 + 0.75 * light * light);
      vec3 ink = mix(uInk, uRed, look.y);
      if (uCutOn > 0.5 && !gl_FrontFacing) {                                // looking at the inside of something means looking at the cut
        float way = mod(vItem, 2.0) < 0.5 ? 1.0 : -1.0, gap = (5.0 + mod(vItem * 1.7, 3.0)) * uScale;
        float h = abs(fract((gl_FragCoord.x + way * gl_FragCoord.y) * 0.7071 / gap) - 0.5) * gap;
        a = 0.10 + 0.62 * (1.0 - smoothstep(0.35 * uScale, 0.95 * uScale, h));
      }
      a *= uAlpha * smoothstep(0.35, 1.0, uDrawn);
      gl_FragColor = vec4(ink * a, a);
    }`,
};

const premultiplied = {
  transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, toneMapped: false,
};

// Every edge of a closed shape with the two faces that meet there. Points in the same place count as one
export function edgesOf(v, i) {
  const same = new Map(), of = new Uint32Array(v.length / 3);
  for (let k = 0; k < of.length; k++) {
    const key = Math.round(v[k * 3] * 40) * 73856093 ^ Math.round(v[k * 3 + 1] * 40) * 19349663 ^ Math.round(
      v[k * 3 + 2] * 40
    ) * 83492791;
    let list = same.get(key);
    if (!list) same.set(key, (list = []));
    const twin = list.find(
      (o) => Math.abs(v[o * 3] - v[k * 3]) < 0.03 && Math.abs(v[o * 3 + 1] - v[k * 3 + 1]) < 0.03 && Math.abs(
        v[o * 3 + 2] - v[k * 3 + 2]
      ) < 0.03
    );
    of[k] = twin ?? k;
    if (twin === undefined) list.push(k);
  }
  const faces = i.length / 3, normal = new Float32Array(faces * 3), edges = new Map(), n = of.length;
  for (let f = 0; f < faces; f++) {
    const [a, b, c] = [of[i[f * 3]], of[i[f * 3 + 1]], of[i[f * 3 + 2]]];
    const ux = v[b * 3] - v[a * 3];
    const uy = v[b * 3 + 1] - v[a * 3 + 1];
    const uz = v[b * 3 + 2] - v[a * 3 + 2];
    const wx = v[c * 3] - v[a * 3];
    const wy = v[c * 3 + 1] - v[a * 3 + 1];
    const wz = v[c * 3 + 2] - v[a * 3 + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, len = Math.hypot(x, y, z);
    if (len < 1e-7) continue;
    normal.set([x / len, y / len, z / len], f * 3);
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const key = p < q ? p * n + q : q * n + p, e = edges.get(key);
      if (e) e[3] = e[3] < 0 ? f : e[3];
      else edges.set(key, [p, q, f, -1]);
    }
  }
  const from = [], to = [], one = [], two = [];
  for (const [p, q, f, g] of edges.values()) {
    const N = (k) => [normal[k * 3], normal[k * 3 + 1], normal[k * 3 + 2]];
    const a = N(f);
    const b = g < 0 ? a : N(g);
    const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    if (g >= 0 && dot > 0.9993) continue;
    from.push(v[p * 3], v[p * 3 + 1], v[p * 3 + 2]);
    to.push(v[q * 3], v[q * 3 + 1], v[q * 3 + 2]);
    one.push(...a, g < 0 || dot < CORNER ? 1 : 0);
    two.push(...b, 0);
  }
  return { from, to, one, two };
}

const plain = () => ({ alpha: 1, weight: 1, fill: 0.075, red: 0, dash: 0, away: [0, 0, 0], size: 1 });

export class Drawing {
  constructor(items) {
    this.ids = items.map((i) => i.id);
    this.index = new Map(this.ids.map((id, k) => [id, k]));
    this.items = items;
    const count = items.reduce((n, i) => n + (i.v?.length ?? 0), 0) / 3;
    const position = new Float32Array(count * 3);
    const which = new Float32Array(count);
    const index = [];
    const from = [], to = [], one = [], two = [], item = [];
    let at = 0;
    this.boxes = items.map((it, k) => {
      const box = new THREE.Box3();
      if (it.v) {
        position.set(it.v, at * 3);
        which.fill(k, at, at + it.v.length / 3);
        for (const t of it.i) index.push(t + at);
        at += it.v.length / 3;
        const e = edgesOf(it.v, it.i);
        for (const [list, more] of [[from, e.from], [to, e.to], [one, e.one],
          [two, e.two]]) for (const x of more) list.push(
          x
        );
        for (let n = e.from.length / 3; n--;) item.push(k);
        for (let n = 0; n < it.v.length; n += 3) box.expandByPoint(
          new THREE.Vector3(it.v[n], it.v[n + 1], it.v[n + 2])
        );
      }
      for (let n = 1; n < (it.lines?.length ?? 0); n++) {
        // a wire: a thread of its own, always as thick as itself
        from.push(...it.lines[n - 1]);
        to.push(...it.lines[n]);
        one.push(0, 0, 0, -1);
        two.push(0, 0, 0, it.thick ?? 0);
        item.push(k);
      }
      for (const p of it.lines ?? []) box.expandByPoint(new THREE.Vector3(...p));
      return box;
    });
    this.edges = item.length;
    const whole = this.box = this.boxes.reduce((b, x) => b.union(x), new THREE.Box3());
    const size = whole.getSize(new THREE.Vector3());
    this.middles = this.boxes.map((b) => b.getCenter(new THREE.Vector3()));

    // The table the graphics card reads: away + alpha, middle + size, weight red dash fill, turn, and the point it turns about
    this.table = new Float32Array(items.length * ROWS * 4);
    this.texture = new THREE.DataTexture(this.table, items.length, ROWS, THREE.RGBAFormat, THREE.FloatType);
    this.now = items.map(plain);
    this.goal = items.map(plain);
    this.turns = items.map(() => ({ q: new THREE.Quaternion(), at: new THREE.Vector3() }));
    this.write();

    const shared = this.shared = {
      uItems: { value: this.texture }, uCut: { value: new THREE.Vector4(0, 0, 1, 1e6) }, uCutOn: { value: 0 },
      uSize: { value: new THREE.Vector2(1600, 900) }, uSheet: { value: new THREE.Vector4(-1e5, -1e5, 1e5, 1e5) },
      uFree: { value: 0 }, uBend: { value: new THREE.Vector3() }, uInk: { value: new THREE.Color() }, uRed: { value: new THREE.Color() },
      uGround: { value: new THREE.Color() }, uAlpha: { value: 1 }, uDrawn: { value: 1 }, uScale: { value: 1 },
      uVeil: { value: 1e6 }, uFoot: { value: 1e6 }, uCalm: { value: new THREE.Vector4(-2e5, -2e5, -1e5, -1e5) },
      uPick: { value: 0 }, uWidth: { value: new THREE.Vector2(0.9, 1.9) }, uNear: { value: 0.01 },
      uFlow: { value: new THREE.Vector3(1 / (size.x || 1), 0.25 / (size.y || 1), 0.5 / (size.z || 1)) },
    };
    const faces = new THREE.BufferGeometry();
    faces.setAttribute('position', new THREE.BufferAttribute(position, 3));
    faces.setAttribute('aItem', new THREE.BufferAttribute(which, 1));
    faces.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
    const lines = this.lineGeometry(from, to, one, two, item);
    const face = (extra) => new THREE.ShaderMaterial({
      ...FACES, uniforms: { ...shared }, side: THREE.DoubleSide, ...extra
    });
    const line = (extra, own = {}) => new THREE.ShaderMaterial({
      ...LINES, uniforms: { ...shared, uHidden: { value: 0 }, ...own }, ...premultiplied, depthWrite: false, ...extra
    });
    const solid = face({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
    const wash = face({
      ...premultiplied, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
    });
    this.object = new THREE.Group();
    this.object.scale.setScalar(0.001);
    this.solid = new THREE.Mesh(faces, solid);
    this.wash = new THREE.Mesh(faces, wash);
    this.behind = new THREE.Mesh(lines, line({ depthFunc: THREE.GreaterDepth }, {
      uHidden: { value: 1 }, uAlpha: (this.hidden = { value: 0 }),
    }));
    this.lines = new THREE.Mesh(lines, line({}));
    this.cutGeometry = this.lineGeometry([], [], [], [], []);
    this.cutLines = new THREE.Mesh(this.cutGeometry, line({}, { uWidth: { value: new THREE.Vector2(0, 0) } }));
    this.cutLines.visible = false;
    [this.solid, this.wash, this.behind, this.lines, this.cutLines].forEach((m, k) => {
      m.renderOrder = k;
      m.frustumCulled = false;
      this.object.add(m);
    });
    this.behind.visible = false;
  }

  lineGeometry(from, to, one, two, item) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    g.setAttribute('aFrom', new THREE.InstancedBufferAttribute(new Float32Array(from), 3));
    g.setAttribute('aTo', new THREE.InstancedBufferAttribute(new Float32Array(to), 3));
    g.setAttribute('aFaceA', new THREE.InstancedBufferAttribute(new Float32Array(one), 4));
    g.setAttribute('aFaceB', new THREE.InstancedBufferAttribute(new Float32Array(two), 4));
    g.setAttribute('aItem', new THREE.InstancedBufferAttribute(new Float32Array(item), 1));
    g.instanceCount = item.length;
    return g;
  }

  // ---- how the parts are drawn

  look(id, props) {
    const k = this.index.get(id);
    if (k !== undefined) Object.assign(this.goal[k], props);
    this.restless = true;
    return this;
  }
  all(props) {
    for (const g of this.goal) Object.assign(
      g,
      typeof props === 'function' ? props(this.ids[this.goal.indexOf(g)]) : props
    );
    this.restless = true;
    return this;
  }
  settle() {
    this.now = this.goal.map((g) => ({ ...g, away: [...g.away] }));
    this.write();
    this.restless = false;
  }

  tick(dt, still) {
    if (!this.restless) return false;
    const k = still ? 1 : 1 - Math.exp(-dt * 7);
    let far = 0;
    this.now.forEach((n, i) => {
      const g = this.goal[i];
      for (const key of ['alpha', 'weight', 'fill', 'red', 'size']) {
        n[key] += (g[key] - n[key]) * k;
        far = Math.max(far, Math.abs(g[key] - n[key]));
      }
      for (let a = 0; a < 3; a++) {
        n.away[a] += (g.away[a] - n.away[a]) * k;
        far = Math.max(far, Math.abs(g.away[a] - n.away[a]) * 0.05);
      }
      n.dash = g.dash;
    });
    if (far < 0.002) this.settle();
    else this.write();
    return true;
  }

  write() {
    const { table, now, middles, turns } = this, n = now.length;
    for (let k = 0; k < n; k++) {
      const s = now[k], m = middles[k], { q, at } = turns[k];
      table.set([...s.away, s.alpha], k * 4);
      table.set([m.x, m.y, m.z, s.size], (n + k) * 4);
      table.set([s.weight, s.red, s.dash, s.fill], (2 * n + k) * 4);
      table.set([q.x, q.y, q.z, q.w], (3 * n + k) * 4);
      table.set([at.x, at.y, at.z, this.items[k].glass ? 1 : 0], (4 * n + k) * 4);
    }
    this.texture.needsUpdate = true;
  }

  turn(ids, at, axis, angle) {
    for (const id of ids) {
      const t = this.turns[this.index.get(id)];
      if (t) { t.at.fromArray(at); t.q.setFromAxisAngle(new THREE.Vector3(...axis).normalize(), angle); }
    }
    this.write();
  }

  // Some of them stand somewhere else altogether: q and p (mm) as a body has them whose own zero is that of the machine. write() when all have their place
  place(ids, q, p) {
    for (const id of ids) {
      const k = this.index.get(id);
      if (k === undefined) continue;
      this.turns[k].at.set(0, 0, 0);
      this.turns[k].q.copy(q);
      this.now[k].away = this.goal[k].away = [p.x, p.y, p.z];
    }
  }

  get drawn() { return this.shared.uDrawn.value; }
  set drawn(k) { this.shared.uDrawn.value = k; }

  // ---- the section

  cut(axis, at, side = 1) {
    const on = at !== null && at !== undefined, n = [0, 0, 0];
    n[axis] = 1;
    this.shared.uCutOn.value = on ? 1 : 0;
    this.cutLines.visible = on;
    if (!on) return;
    this.shared.uCut.value.set(...n.map((x) => x * side), at * side);
    const from = [], to = [], item = [];
    this.items.forEach((it, k) => {
      // where the knife goes through each part: the thickest line of the drawing
      const box = this.boxes[k], away = this.now[k].away, h = at - away[axis];
      if (!it.v || this.now[k].alpha < 0.3 || box.min.getComponent(axis) > h || box.max.getComponent(axis) < h) return;
      const { v, i } = it;
      for (let t = 0; t < i.length; t += 3) {
        const p = [];
        for (let e = 0; e < 3; e++) {
          const a = i[t + e] * 3, b = i[t + (e + 1) % 3] * 3, x = v[a + axis] - h, y = v[b + axis] - h;
          if (x < 0 === y < 0) continue;
          const f = x / (x - y);
          p.push(v[a] + (v[b] - v[a]) * f, v[a + 1] + (v[b + 1] - v[a + 1]) * f, v[a + 2] + (v[b + 2] - v[a + 2]) * f);
        }
        if (p.length === 6) {
          from.push(p[0], p[1], p[2]);
          to.push(p[3], p[4], p[5]);
          item.push(k);
        }
      }
    });
    const one = [], two = [];
    for (let n2 = item.length; n2--;) { one.push(0, 0, 0, -1); two.push(0, 0, 0, 1); }
    this.cutLines.geometry.dispose();
    this.cutLines.geometry = this.lineGeometry(from, to, one, two, item);
  }

  dispose() {
    this.solid.geometry.dispose();
    this.lines.geometry.dispose();
    this.cutLines.geometry.dispose();
    this.texture.dispose();
    for (const m of this.object.children) m.material.dispose();
    this.object.removeFromParent();
  }
}
