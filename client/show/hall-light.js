// The light of a hall for the crew. In the workshop their skins and gloves stand in the light of look-lab/room-light.js; where there is no
// workshop (the box, the yard) they need the same face to it and nothing behind it: three.js's own lamps and scene.environment light them.
//
//   const crew = new Crew(scene, { renderer, camera, key, room: new HallLight() })
//
// tAO, uAO: the soft shade in corners, for a picture that makes one (look-lab/picture.js). Without it nothing is changed.
import { Vector4 } from 'three';

export class HallLight {
  constructor({ sun = null, floor = [-9, -9, 9, 9, 5] } = {}) {
    const [x0, y0, x1, y1, eaves] = floor;
    this.seen = new WeakSet(); this.done = new WeakSet(); this.sun = sun; this.power = { sun: 1 };
    this.set = { sun: { d: [0, 0, 1] }, room: { x0, y0, x1, y1, eaves } };
    this.uniforms = { uJitter: { value: 0 }, tAO: { value: null }, uAO: { value: new Vector4(0, 1, 1, 0) } };
  }

  install(material) {
    if (this.done.has(material)) return;                          // bodies ask for it themselves, and the crew asks again for whatever it finds
    this.done.add(material);
    const { uniforms } = this, before = material.onBeforeCompile, key = material.customProgramCacheKey.bind(material);
    material.onBeforeCompile = (shader, renderer) => {
      before?.call(material, shader, renderer); Object.assign(shader.uniforms, uniforms);
      if (shader.fragmentShader.includes('uniform vec4 uAO;')) return;           // a copy of a surface that had it already (fun/material.js)
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tAO; uniform vec4 uAO;')
        .replace('#include <opaque_fragment>', `if (uAO.x > .5) { float dim = mix(1., texture2D(tAO, gl_FragCoord.xy * uAO.yz).r, uAO.w); vec3 shine = totalEmissiveRadiance; outgoingLight = shine + (outgoingLight - shine) * mix(dim * dim, 1., dim); }\n#include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => `${key()}|hall`; material.needsUpdate = true;
  }

  adopt(root) { root.traverse((o) => { for (const m of [o.material].flat()) if (m?.isMeshStandardMaterial && !this.seen.has(m)) { this.seen.add(m); this.install(m); } }); return root; }
}
