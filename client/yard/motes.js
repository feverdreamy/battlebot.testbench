// Dust, sparks and smoke. Dust and smoke are soft balls that drift; sparks are short streaks along the way they fly, and they bounce once or twice.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, LineSegments, NormalBlending, Points,
  ShaderMaterial, Vector3
} from 'three';

export class Dust {
  constructor(parent, count = 900) {
    Object.assign(
      this,
      {
        count, next: 0,
        list: Array.from(
          { length: count }, () => ({ life: 0, all: 1, p: new Vector3(), v: new Vector3(), size: 1, c: new Color(), a: 0 })
        )
      }
    );
    const g = this.g = new BufferGeometry();
    for (const [name, n] of [['position', 3], ['tint', 4], ['size', 1]]) g.setAttribute(
      name, new BufferAttribute(new Float32Array(count * n), n).setUsage(DynamicDrawUsage)
    );
    this.material = new ShaderMaterial({ transparent: true, depthWrite: false, blending: NormalBlending, uniforms: {
      uTall: { value: 1 }, uBright: { value: 1 }
    },
      vertexShader: 'attribute vec4 tint; attribute float size; varying vec4 vTint; uniform float uTall; void main() { vTint = tint; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = min(700.0, size * uTall * projectionMatrix[1][1] / max(-p.z, 0.05) * 0.5); }',
      fragmentShader: 'varying vec4 vTint; uniform float uBright; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float d = dot(q, q); if (d > 1.0) discard; float a = (1.0 - d) * (1.0 - d); gl_FragColor = vec4(vTint.rgb * uBright, vTint.a * a); }'
    });
    this.points = new Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    parent.add(this.points);
  }

  puff(at, { v = [0, 0, .2], spread = .3, size = .5, life = 3, a = .22, colour = '#8d8272' } = {}) {
    const m = this.list[this.next = (this.next + 1) % this.count], r = () => (Math.random() - .5) * 2;
    m.p.set(at[0] + r() * spread * .3, at[1] + r() * spread * .3, at[2] + r() * spread * .2);
    m.v.set(v[0] + r() * spread, v[1] + r() * spread, v[2] + Math.abs(r()) * spread * .6);
    m.life = m.all = life * (.6 + Math.random() * .8);
    m.size = size * (.6 + Math.random() * .8);
    m.a = a;
    m.c.set(colour);
  }

  update(dt, tall, bright = 1) {
    const { position, tint, size } = this.g.attributes;
    this.material.uniforms.uTall.value = tall;
    this.material.uniforms.uBright.value = bright;
    this.list.forEach((m, k) => {
      if (m.life <= 0) { size.array[k] = 0; tint.array[k * 4 + 3] = 0; return; }
      m.life -= dt;
      m.v.multiplyScalar(Math.exp(-dt * 1.3));
      m.p.addScaledVector(m.v, dt);
      const q = Math.min(1, 1 - m.life / m.all);
      m.p.toArray(position.array, k * 3);
      m.c.toArray(tint.array, k * 4);
      tint.array[k * 4 + 3] = m.a * Math.min(1, q * 9) * (1 - q) ** 1.4;
      size.array[k] = m.size * (1 + q * 3.2);
    });
    position.needsUpdate = tint.needsUpdate = size.needsUpdate = true;
  }
}

export class Sparks {
  constructor(parent, count = 700) {
    Object.assign(
      this,
      {
        count, next: 0, list: Array.from({ length: count }, () => ({ life: 0, all: 1, p: new Vector3(), v: new Vector3(), k: 1 }))
      }
    );
    const g = this.g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(count * 6), 3).setUsage(DynamicDrawUsage));
    g.setAttribute('color', new BufferAttribute(new Float32Array(count * 6), 3).setUsage(DynamicDrawUsage));
    this.lines = new LineSegments(
      g,
      new ShaderMaterial(
        {
          transparent: true, depthWrite: false, blending: AdditiveBlending,
          vertexShader: 'attribute vec3 color; varying vec3 c; void main() { c = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: 'varying vec3 c; void main() { gl_FragColor = vec4(c, 1.0); }'
        }
      )
    );
    this.lines.frustumCulled = false; parent.add(this.lines);
  }

  fly(at, way, n = 6, speed = 4, spread = .5) {
    for (let k = 0; k < n; k++) {
      const s = this.list[this.next = (this.next + 1) % this.count], r = () => (Math.random() - .5) * 2 * spread;
      s.p.set(...at);
      s.v.set(way[0] + r(), way[1] + r(), way[2] + r()).normalize().multiplyScalar(speed * (.4 + Math.random()));
      s.life = s.all = .35 + Math.random() * .75;
      s.k = .5 + Math.random();
    }
  }

  update(dt) {
    const { position, color } = this.g.attributes;
    this.list.forEach((s, k) => {
      const o = k * 6; if (s.life <= 0) { position.array.fill(0, o, o + 6); color.array.fill(0, o, o + 6); return; }
      s.life -= dt;
      s.v.z -= 9.81 * dt;
      s.v.multiplyScalar(Math.exp(-dt * .7));
      s.p.addScaledVector(s.v, dt);
      if (s.p.z < .01 && s.v.z < 0) { s.p.z = .01; s.v.z *= -.42; s.v.x *= .6; s.v.y *= .6; }
      const q = Math.max(0, s.life / s.all), b = 26 * s.k * q ** 1.5;
      s.p.toArray(position.array, o);
      position.array[o + 3] = s.p.x - s.v.x * .016;
      position.array[o + 4] = s.p.y - s.v.y * .016;
      position.array[o + 5] = s.p.z - s.v.z * .016;
      for (const e of [0, 3]) {
        const f = e ? .25 : 1;
        color.array[o + e] = b * f;
        color.array[o + e + 1] = b * f * (.35 + .45 * q);
        color.array[o + e + 2] = b * f * (.08 + .35 * q * q);
      }
    });
    position.needsUpdate = color.needsUpdate = true;
  }
}
