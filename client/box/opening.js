// First shot of a large recording. The meshes belong to the tape, as do the position of every
// link and the angle of every spindle. Only the light and the materials are simpler. The director
// takes over before the first contact, with the cut surfaces, sparks and sound ready for it.
import { BufferAttribute, BufferGeometry, Color, DirectionalLight, FogExp2, Group, HemisphereLight, Mesh, MeshPhongMaterial, PerspectiveCamera, PlaneGeometry, Scene, Vector3 } from 'three';
import { flatColour } from '../look.js';
import { decodeMesh } from '../look/skin.js';
import { surfaceTextures } from '../look/textures.js';
import { yardPlan } from './yard.js';
import { WARM } from './rig.js';

// These leave the geometry of both machines alone. Everything else, even an unknown event
// in an older recording, is left to the fully lit arena. Don't cross a round or a cutback.
const SAFE = new Set(['move', 'plan', 'show', 'round', 'say']);
const UP = new Vector3(0, 0, 1);

function machine(scene, model, side, materials) {
  const links = model.links.map((link) => {
    const node = new Group(); scene.add(node);
    return { node, link, name: `${side}:${link.id}`, axis: new Vector3().fromArray(link.axis ?? [0, 0, 1]).normalize(), at: new Vector3().fromArray(link.at ?? [0, 0, 0]).multiplyScalar(0.001) };
  });
  const coats = new Map();
  for (const look of model.looks ?? []) if (look.lies === 'finish' && look.colours?.length) {
    for (const item of look.items ?? [look.item]) coats.set(item, look.colours[0]);
  }
  for (const item of model.items) {
    if (!item.mesh) continue;
    const raw = item.mesh.raw ??= decodeMesh(item.mesh);               // used again by the full model (Pool.raw)
    const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(raw.v, 3)).setIndex(new BufferAttribute(raw.i, 1));
    geometry.computeVertexNormals();
    const colour = coats.get(item.id) ?? flatColour(item), clear = item.look === 'polycarbonate', key = [colour, clear].join();
    if (!materials.has(key)) materials.set(key, new MeshPhongMaterial({ color: colour, flatShading: true, shininess: 48, specular: '#75757a', transparent: clear, opacity: clear ? 0.24 : 1, depthWrite: !clear }));
    const part = new Mesh(geometry, materials.get(key)); part.scale.setScalar(0.001);
    part.castShadow = !clear; part.receiveShadow = true;
    (links[item.link] ?? links[0]).node.add(part);
  }
  const out = new Float64Array(7);
  return {
    centre: links[0].node.position,
    size: Math.max(...model.max.map((v, k) => (v - model.min[k]) * 0.001)),
    height: (model.max[2] - model.min[2]) * 0.001,
    pose(tape, t) {
      for (const { node, link, name, at, axis } of links) {
        if (tape.pose(name, t, out)) {
          node.position.fromArray(out); node.quaternion.fromArray(out, 3);
          if (node.parent !== scene) scene.add(node);
        } else {
          // A free-running spindle has an angle instead of a pose. It turns on the moving parent.
          const parent = links[link.parent]?.node ?? scene;
          if (parent !== node && node.parent !== parent) parent.add(node);
          node.quaternion.setFromAxisAngle(axis, tape.turn(name, t)?.[0] ?? 0);
          node.position.copy(at).applyQuaternion(node.quaternion).negate().add(at);
        }
      }
    },
  };
}

// The same ground plan, ring and starting squares as in the yard, in the light of two lamps.
function floor({ box, name, mass }) {
  const map = yardPlan(box, { name, mass }, 1024);
  const material = new MeshPhongMaterial({ map, shininess: 10, specular: '#2a2d34' });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.yardNoise = { value: surfaceTextures().noise };
    shader.fragmentShader = 'uniform sampler2D yardNoise;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      vec3 plan = texture2D(map, vMapUv).rgb;
      vec2 slab = abs(fract(vMapUv * 4.0) - 0.5);
      float gap = smoothstep(0.497, 0.5, max(slab.x, slab.y));
      float grain = texture2D(yardNoise, vMapUv * 21.6).g, damp = texture2D(yardNoise, vMapUv * 3.12).r;
      vec3 stone = mix(vec3(0.135, 0.131, 0.125), vec3(0.235, 0.229, 0.217), damp * 0.55 + grain * 0.45);
      stone *= 1.0 - 0.60 * plan.r - 0.72 * gap;
      diffuseColor.rgb = mix(max(vec3(0.0), stone), vec3(0.62, 0.61, 0.58), plan.g * (1.0 - plan.b));
    `);
  };
  return Object.assign(new Mesh(new PlaneGeometry(box, box), material), { receiveShadow: true });
}

export class Opening {
  static until(tape) {
    const { head, events, open, rounds } = tape;
    if (!tape.ended || !tape.result || tape.failed || head?.robots?.length !== 2 || !(head.arena?.box > 10)) return 0;
    if (!head.robots.every((m) => m.links?.length && m.min && m.max)) return 0;
    // A slipping hub changes the spin already on the tape and the line under the name, but
    // nothing comes off. A snapped or thrown belt must be seen going, so wait for that scene.
    const first = events.find((e) => !SAFE.has(e.e) && !(e.e === 'drive' && e.why === 'hub slipped'));
    return Math.max(0, Math.min(open, rounds[0]?.to ?? Infinity, first?.t ?? Infinity) - 0.12);
  }

  constructor(arena) {
    this.arena = arena; this.until = Opening.until(arena.tape); this.run = arena.run;
    const { head } = arena, scene = this.scene = new Scene(), materials = this.materials = new Map();
    const camera = this.camera = new PerspectiveCamera(36, 1, 0.04, 120); camera.up.copy(UP);
    const key = this.key = new DirectionalLight(WARM, 3.6), rim = new DirectionalLight('#b9c8ff', 2.1);
    key.castShadow = true; key.shadow.mapSize.set(1536, 1536); key.shadow.bias = -0.00035; key.shadow.normalBias = 0.01;
    const span = head.arena.box * 0.48;
    Object.assign(key.shadow.camera, { left: -span, right: span, top: span, bottom: -span });
    key.position.set(-4, -3, 8); rim.position.set(4, 3, 3);
    scene.background = new Color('#07080c'); scene.fog = new FogExp2(scene.background, 0.042);
    this.ground = floor(head.arena);
    scene.add(key, rim, new HemisphereLight('#dfe6ff', '#75757a', 1.1), this.ground);
    this.pair = head.robots.map((m, side) => machine(scene, m, side, materials));
    const note = this.note = document.createElement('div');
    Object.assign(note.style, { position: 'absolute', bottom: '9rem', left: '0', right: '0', textAlign: 'center', color: '#e8ebee', fontSize: 'var(--t2)', textShadow: '0 1px 4px #07080c', pointerEvents: 'none' });
    arena.root.append(note);
  }

  start() {
    this.arena.renderer.domElement.style.opacity = 1;
    this.since = performance.now(); this.tick(this.since);
  }

  seek(t) {
    this.requested = t > this.until ? t : null;
    if (this.requested === null) this.arena.t = Math.max(0, t);
  }

  tick(now) {
    const a = this.arena; if (a.run !== this.run) return;
    // Ease into the first hit without ever showing it twice. The clock and ruler stay on the
    // real tape time, including while paused. A jump past it goes straight to the full scene.
    const rate = Math.min(0.25, this.until / 14, (this.until - a.t) / 2);
    if (!a.paused && this.requested == null) a.t = Math.min(this.until, a.t + Math.max(0, Math.min(0.1, (now - this.since) / 1000)) * a.speed * rate);
    this.since = now;
    const text = this.requested != null ? 'Going to that moment' : rate < 0.03 ? 'The rest of the picture is loading' : 'Opening in slow motion';
    if (this.note.textContent !== text) this.note.textContent = text;
    this.draw();
    this.frame = requestAnimationFrame((time) => this.tick(time));
  }

  draw() {
    const { arena, camera, pair } = this, { tape, renderer, t } = arena;
    for (const body of pair) body.pose(tape, t);
    const [a, b] = pair, centre = new Vector3().lerpVectors(a.centre, b.centre, 0.5);
    const w = a.centre.distanceTo(b.centre) + (a.size + b.size) / 2, h = Math.max(a.height, b.height);
    centre.z = h * 0.43;
    camera.aspect = arena.camera.aspect; camera.updateProjectionMatrix();
    const range = Math.max(2.5 * w / camera.aspect, 3.6 * h, 1.3 * w, 0.5);
    const turn = 0.23 * Math.cos(1.1 * t), lift = 0.53 + 0.1 * Math.cos(0.85 * t);
    camera.position.set(Math.sin(turn), -Math.cos(turn), lift).normalize().multiplyScalar(range).add(centre);
    camera.lookAt(centre);
    const target = renderer.getRenderTarget();
    try { renderer.setRenderTarget(null); renderer.render(this.scene, camera); }
    finally { renderer.setRenderTarget(target); }
  }

  dispose() {
    cancelAnimationFrame(this.frame); this.note.remove(); this.key.shadow.dispose();
    this.scene.traverse((o) => o.geometry?.dispose());
    this.ground.material.map.dispose(); this.ground.material.dispose();
    for (const m of this.materials.values()) m.dispose();
  }
}
