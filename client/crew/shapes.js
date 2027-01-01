// Building blocks for the tools of the crew. Everything put into one Shapes becomes one mesh with one material, whatever it is made of,
// so a whole box of tools costs next to nothing to draw.
//   const p = new Shapes(); p.rod('steel', [0,0,0], [0,0,.1], .004); p.block('rubber', at, size, round); group.add(p.done())
// Metres. The material is an ordinary three.js one, lit by whatever lights and surroundings the scene has.
import {
  BoxGeometry, BufferAttribute, CatmullRomCurve3, Color, CylinderGeometry, Euler, ExtrudeGeometry, Group, LatheGeometry, Matrix4, Mesh, MeshPhysicalMaterial,
  Quaternion, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// The colours are those of the shop (calm.js). [colour, how much of a metal it is, how rough, how much it shines by itself]
export const STUFF = {
  steel: ['#c9ccd1', 1, 0.26], brushed: ['#aeb2b8', 1, 0.42], dark: ['#4b4e55', 1, 0.44], black: ['#24262b', 1, 0.5], brass: ['#c8963f', 1, 0.3], copper: ['#bd6f45', 1, 0.3],
  chrome: ['#eceff3', 1, 0.1], gun: ['#6d727b', 1, 0.35], tungsten: ['#8d9098', 1, 0.3],
  rubber: ['#1d1e22', 0, 0.75], grip: ['#2f3a3f', 0, 0.66], red: ['#c8402a', 0, 0.36], orange: ['#dd7a35', 0, 0.36], yellow: ['#e9a92c', 0, 0.36], blue: ['#22586b', 0, 0.36], teal: ['#79ad9d', 0, 0.36],
  green: ['#5b8a55', 0, 0.36], white: ['#ddd6c6', 0, 0.45], grey: ['#7d8184', 0, 0.5], cream: ['#f0e2c4', 0, 0.55], ceramic: ['#e3a279', 0, 0.3], glass: ['#10151c', 0.2, 0.08],
  wood: ['#c98e5a', 0, 0.6], ash: ['#dcb886', 0, 0.55], leather: ['#a5713f', 0, 0.7], paper: ['#f6f2e6', 0, 0.9], abrasive: ['#5b4a3f', 0, 0.95], cloth: ['#6d7480', 0, 0.95], layout: ['#23297a', 0, 0.85], line: ['#e8ebee', 0, 0.8],
  lit: ['#8fe6d0', 0, 0.3, 0.9], led: ['#4dff7a', 0, 0.3, 2.2], amber: ['#ffb43c', 0, 0.3, 1.6],
};

function material(extra) {
  const m = new MeshPhysicalMaterial({ color: '#ffffff', metalness: 1, roughness: 1, clearcoat: 1, clearcoatRoughness: 0.08, vertexColors: true, ...extra });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 finish; varying vec3 vFinish;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFinish;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= vFinish.x; roughnessFactor *= vFinish.y;')
      // painted things have a clear coat, bare metal, rubber and wood have none
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= (1.0 - vFinish.x) * (1.0 - smoothstep(0.44, 0.56, vFinish.y));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vFinish.z;');
  };
  m.customProgramCacheKey = () => 'crew-tools';
  return m;
}
let solid = null, see = null;
export const solidMaterial = () => (solid ??= material());
const clearMaterial = () => (see ??= material({ transparent: true, opacity: 0.32, depthWrite: false }));

const Y = new Vector3(0, 1, 0), v3 = (p) => (p instanceof Vector3 ? p.clone() : new Vector3(...p));

export class Shapes {
  constructor() { this.list = []; this.clear = []; this.at = new Matrix4(); }

  // from now on everything is placed in this frame (position, [rotation x, y, z])
  frame(position = [0, 0, 0], turn = [0, 0, 0]) { this.at.compose(v3(position), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(1, 1, 1)); return this; }

  add(material, geometry, position = [0, 0, 0], turn = null) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.uv) g.setAttribute('uv', new BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(new Matrix4().compose(v3(position), turn instanceof Quaternion ? turn : new Quaternion().setFromEuler(new Euler(...(turn ?? [0, 0, 0]))), new Vector3(1, 1, 1)).premultiply(this.at));
    const [colour, metal, rough, glow = 0] = STUFF[material] ?? (material === 'clear' ? ['#dfeef2', 0, 0.1] : [material, 0, 0.42]), n = g.attributes.position.count;
    const c = new Color(colour), colours = new Float32Array(n * 3), finish = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { colours.set([c.r, c.g, c.b], i * 3); finish.set([metal, rough, glow], i * 3); }
    g.setAttribute('color', new BufferAttribute(colours, 3));
    g.setAttribute('finish', new BufferAttribute(finish, 3));
    (material === 'clear' ? this.clear : this.list).push(g);
    return this;
  }

  // a round bar between two points; r2 is the radius at the far end
  rod(material, from, to, r, r2 = r, sides = 20) {
    const a = v3(from), b = v3(to), long = a.distanceTo(b);
    return this.add(material, new CylinderGeometry(r2, r, long, sides), a.clone().lerp(b, 0.5), new Quaternion().setFromUnitVectors(Y, b.sub(a).normalize()));
  }

  box(material, at, size, turn) { return this.add(material, new BoxGeometry(...size), at, turn); }
  block(material, at, size, round = 0.003, turn) { return this.add(material, new RoundedBoxGeometry(...size, 3, Math.min(round, Math.min(...size) * 0.499)), at, turn); }
  ball(material, at, r, stretch) { const g = new SphereGeometry(r, 20, 14); if (stretch) g.scale(...stretch); return this.add(material, g, at); }
  ring(material, at, r, thick, turn, arc = Math.PI * 2) { return this.add(material, new TorusGeometry(r, thick, 10, 36, arc), at, turn); }
  tube(material, points, r, sides = 10) { const line = new CatmullRomCurve3(points.map(v3), false, 'centripetal'); return this.add(material, new TubeGeometry(line, Math.max(8, points.length * 8), r, sides)); }

  // [[radius, along], …] turned round the way from `at` along `dir`
  turned(material, profile, at = [0, 0, 0], dir = [0, 0, 1], sides = 28) {
    return this.add(material, new LatheGeometry(profile.map(([r, y]) => new Vector2(Math.max(r, 1e-5), y)), sides), at, new Quaternion().setFromUnitVectors(Y, v3(dir).normalize()));
  }

  // an outline in x and y, `deep` along z, starting at z = 0
  plate(material, outline, deep, at, turn, bevel = 0) {
    const shape = outline instanceof Shape ? outline : new Shape(outline.map((p) => new Vector2(...p)));
    return this.add(material, new ExtrudeGeometry(shape, { depth: deep, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 18 }), at, turn);
  }

  done(name = '', shadow = true) {
    const group = new Group();
    group.name = name;
    const put = (list, mat, casts) => {
      if (!list.length) return;
      const mesh = new Mesh(mergeGeometries(list), mat);
      list.forEach((g) => g.dispose());
      mesh.castShadow = casts;
      mesh.receiveShadow = true;
      group.add(mesh);
    };
    put(this.list, solidMaterial(), shadow);
    put(this.clear, clearMaterial(), false);
    this.list = []; this.clear = [];
    return group;
  }
}
