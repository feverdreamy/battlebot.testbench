// The lab page of looks: public/fun.html. Its files come from tools/fun.mjs.
//   ?sheet=<family>        a shelf, one thing on each stand
//   ?on=<name>             a robot of robots/dressed, with everything it wears
//   &eye=x,y,z &at=x,y,z   where the camera stands and looks, m · &fov= · &look=<id> goes close to one thing · &haze=0..1 · &dark
//   &wind=x,y,z            m/s; the shelf of cloth has some of its own
//   &spin=0..1             weapons turn · &shake  the robot is knocked about, to see things swing
//   &with=<name>,<name>    more robots of the same kind beside it, 0.7 m apart, to see what a full hall costs · &bare  without looks
// window.lab: { worn, built, stage, still(seconds), cost(frames) }
import {
  ACESFilmicToneMapping, Color, Fog, Mesh, MeshPhysicalMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene,
  Vector3, WebGLRenderer
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FAMILIES, LOOKS } from '../../core/fun/list.js';
import { buildModel, studioLight } from '../look.js';
import { Dressing } from './box.js';
import { Loose } from './fly.js';
import { dress, pick } from './index.js';
import { Light } from './lamp.js';
import { takePhoto } from './photo.js';

const host = document.getElementById('host'), names = document.getElementById('names'), head = document.getElementById('head'),
  ask = new URLSearchParams(location.search);
const triple = (key, usual) => (ask.get(key) ? ask.get(key).split(',').map(Number) : usual);

function stage() {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = ask.has('dark') ? 0.75 : 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  host.append(renderer.domElement);
  const scene = new Scene(), camera = new PerspectiveCamera(Number(ask.get('fov') ?? 30), 1, 0.005, 40), light = new Light(scene),
    loose = new Loose(scene);
  scene.background = new Color(ask.has('dark') ? '#0a0c14' : '#2b3040');
  scene.fog = new Fog(scene.background, 2.2, 7);
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, renderer.domElement);
  studioLight(renderer, scene);
  if (ask.has('dark')) {
    scene.environmentIntensity = 0.12;
    scene.traverse((o) => { if (o.isLight && !o.userData.look) o.intensity *= 0.08; });
  }
  const floor = new Mesh(new PlaneGeometry(60, 60), new MeshPhysicalMaterial({ color: '#343a49', roughness: 0.5 }));
  floor.receiveShadow = true;
  scene.add(floor);
  const size = () => {
    renderer.setPixelRatio(devicePixelRatio);
    renderer.setSize(host.clientWidth, host.clientHeight);
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', size);
  size();
  return { renderer, scene, camera, controls, light, loose, floor };
}

function lookFrom(s, eye, at) { s.camera.position.fromArray(eye); s.controls.target.fromArray(at); s.controls.update(); }

function heading(title, text) {
  const h = document.createElement('h1'), p = document.createElement('p');
  h.textContent = title;
  p.textContent = text;
  head.append(h, p);
  if (ask.has('plain')) head.remove();
}

function shelves(s, model) {
  const labels = model.labels ?? [], spans = labels.map(({ text }) => {
    const el = document.createElement('span');
    el.textContent = LOOKS[text]?.name ?? text;
    names.append(el);
    return el;
  }), v = new Vector3();
  return () => labels.forEach(({ at }, k) => {
    v.set(at[0] / 1000, at[1] / 1000, at[2] / 1000).project(s.camera);
    spans[k].style.left = `${((v.x + 1) / 2) * host.clientWidth}px`;
    spans[k].style.top = `${((1 - v.y) / 2) * host.clientHeight + 4}px`;
  });
}

const windOf = (file) => {
  const w = triple('wind', file === 'sheet-cloth' ? [-0.8, 2.6, 0] : null);
  return w && new Vector3(...w);
};

// The others that stand beside it, dressed as well: → what to call in every frame
async function company(s, first) {
  const all = [];
  for (const [k, name] of (ask.get('with') ?? '').split(',').filter(Boolean).entries()) {
    const model = await (await fetch(`fun/on-${name}.json`)).json(), built = buildModel(model), side = k % 2 ? 1 : -1;
    built.group.position.set(0, side * 0.7 * Math.ceil((k + 1) / 2), -(model.min?.[2] ?? 0) / 1000);
    s.scene.add(built.group);
    s.scene.updateMatrixWorld(true);
    all.push(dress(built, ask.has('bare') ? [] : model.looks, { scene: s.scene, light: s.light, loose: s.loose }));
  }
  return (dt, how) => { for (const worn of all) worn.update(dt, { ...how, speeds: {} }); return [first, ...all]; };
}

// Milliseconds of one frame, with the graphics card's part: it is asked for a pixel, so it has to be done
function costOf(s, frame, frames) {
  const gl = s.renderer.getContext(), pixel = new Uint8Array(4), all = [];
  for (let k = 0; k < frames + 5; k++) {
    const from = performance.now();
    frame(1 / 60);
    const js = performance.now() - from;
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    if (k >= 5) all.push([js, performance.now() - from]);
  }
  const middle = (k) => all.map((a) => a[k]).sort((a, b) => a - b)[all.length >> 1], { calls, triangles } = s.renderer.info.render;
  return { js: middle(0), all: middle(1), calls, triangles };
}

async function show(file, isSheet) {
  const model = await (await fetch(`fun/${file}.json`)).json(), s = stage(), built = buildModel(model),
    low = (model.min?.[2] ?? 0) / 1000;
  built.group.position.z = -low;
  s.scene.add(built.group);
  s.scene.updateMatrixWorld(true);
  const worn = dress(
    built, ask.has('bare') ? [] : model.looks, { scene: s.scene, light: s.light, loose: s.loose, onSound: (e) => { window.heard = e.what; } }
  );
  built.worn = worn;
  const others = await company(s, worn);
  const [w, d, h] = [model.max[1] - model.min[1], model.max[0] - model.min[0], model.max[2] - model.min[2]].map((x) => x / 1000);
  if (isSheet) {
    const half = Math.tan((s.camera.fov * Math.PI) / 360),
      far = Math.max((w * 1.1) / (2 * half * s.camera.aspect), (h * 1.35) / (2 * half)) + d * 0.3;
    lookFrom(s, triple('eye', [far, 0, h * 0.5 + far * 0.3]), triple('at', [-d * 0.4, 0, h * 0.47]));
  } else lookFrom(s, triple('eye', [0.62, 0.46, 0.4]), triple('at', [0.01, 0, 0.08]));
  const place = isSheet ? shelves(s, model) : () => {}, family = FAMILIES.find((f) => `sheet-${f.family}` === file);
  heading(
    family ? family.name : model.name,
    family ? `${family.ids.length} things: ${family.say}.` : `${model.looks.length} looks, ${Math.round(model.mass * 100) / 100} kg`
  );
  if (worn.say.length) console.error(`could not be made: ${worn.say.join(' | ')}`);
  if (worn.unmade.length) console.log(`still to be modelled: ${worn.unmade.join(', ')}`);

  // beams end where they end in the game
  const hall = new Dressing(s.scene, { half: 3, lid: 3 });
  let solid = null;
  const ray = (from, way) => hall.reach(from, way, solid ??= hall.solids([built]));
  const state = {
    t: 0, angle: 0, spin: Number(ask.get('spin') ?? 0), haze: Number(ask.get('haze') ?? 0), power: 1, shake: ask.has('shake'),
    home: built.group.position.clone(), wind: windOf(file)
  };
  const frame = (dt) => {
    solid = null;
    state.t += dt;
    if (state.spin) {
      state.angle += state.spin * 40 * dt;
      for (const l of built.linkList) if (l.type === 'spin' && !l.wheel) built.setSpin(l.id, state.angle, state.spin * 300);
    }
    if (state.shake) {
      built.group.position.set(
        state.home.x + 0.05 * Math.sin(state.t * 5), state.home.y + 0.03 * Math.sin(state.t * 7.3), state.home.z
      );
      built.group.rotation.z = 0.12 * Math.sin(state.t * 4.1);
    }
    s.scene.updateMatrixWorld(true);
    worn.update(
      dt, {
        camera: s.camera, ray, haze: state.haze, wind: state.wind, power: state.power,
        speeds: { weapon: state.spin, drum: state.spin }
      }
    );
    others(dt, { camera: s.camera, ray, haze: state.haze, wind: state.wind, power: state.power });
    s.light.update(s.camera);
    s.loose.update(dt, {});
    s.renderer.render(s.scene, s.camera);
    place();
  };
  const close = (id, far = 3.2) => {
    const p = pick(worn, id);
    if (!p) return;
    const r = Math.max(0.03, Math.min(0.3, p.size)), off = p.out.clone();
    if (Math.abs(off.z) > 0.7) off.add(new Vector3(0.9, 0.5, 0));
    else off.add(new Vector3(0.25, 0.25 * Math.sign(off.y || 1), 0.35));
    off.normalize();
    const c = p.at.clone().addScaledVector(p.out, r * 0.2);
    lookFrom(s, c.clone().addScaledVector(off, r * far).toArray(), c.toArray());
  };
  if (ask.get('look')) close(ask.get('look')); let last = performance.now(), running = true;
  s.renderer.setAnimationLoop((now) => { const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now; if (running) frame(dt); });
  // for pictures: stops the clock, lets everything come to rest, and draws that one moment
  window.lab = { worn, built, stage: s, state, frame, close, model, still(seconds = 1.4) {
    running = false;
    for (let t = 0; t < seconds; t += 1 / 60) frame(1 / 60);
    return s.renderer.info.render;
  }, cost(frames = 40) { running = false; return costOf(s, frame, frames); }, async mirror(near = null) {
    // what an agent gets that looks into the mirror
    const jpg = await takePhoto({ renderer: s.renderer, scene: s.scene, camera: s.camera, built, model, stand: built.group, near }),
      img = new Image();
    img.src = `data:image/jpeg;base64,${jpg}`;
    img.style.cssText = 'position:absolute;right:20px;bottom:20px;border:6px solid #e8ebee';
    document.body.append(img);
    return jpg.length;
  } };
}

function overview() {
  heading('The dressing-up aisle', `${Object.keys(LOOKS).length} things in ${FAMILIES.length} families.`);
  const p = document.createElement('p');
  for (const f of FAMILIES) {
    const a = document.createElement('a');
    a.href = `?sheet=${f.family}`;
    a.textContent = `${f.name} (${f.ids.length})`;
    p.append(a);
  }
  head.append(p);
  for (const name of ['bath-time', 'year-of-the-pin']) {
    const a = document.createElement('a');
    a.href = `?on=${name}`;
    a.textContent = name;
    head.append(a);
  }
}

if (ask.get('sheet')) show(`sheet-${ask.get('sheet')}`, true);
else if (ask.get('on')) show(`on-${ask.get('on').replace(/^.*\/|\.json$/g, '')}`, false);
else overview();
