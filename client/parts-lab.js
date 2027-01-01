// A page to look at display models of parts. Data: public/parts.json and public/parts-present.bin (node tools/parts-json.mjs). No game server needed.
//   parts.html?kind=motor                  the parts of a kind (or of a form: ?kind=outrunner) on the ground, to walk round
//   parts.html?id=motor-3536-910,lipo-4s-1300
//   parts.html?sheet=motor[&page=2]        (or a list of ids) contact sheet with names and a 10 mm scale; a missing model shows the present
//   mesh, with its name in red
//   parts.html?near=motor-3536-910[&d=100][&views=front,back,left,right,top,under]     one part from d mm, from three sides
//   parts.html?close=motor-3536-910,lipo-4s-1300:top[&d=100]   several parts next to each other, each from d mm (a view may follow the id)
//   parts.html?sampler=stuff | bits | shapes    what the kit has (parts/sampler.js)
//   parts.html?shelf=400[&walk]            a shelf full of parts, one draw call (many.js)
//   parts.html?store                       every kind, 3 to 30 of each, on shelves at 2560 x 1440, and what that costs (parts-store.js)
//   parts.html?robot                       a house robot in its display models, whole or damaged (parts-robot.js; node tools/parts-robot.mjs rolling-pin)
//   parts.html?list                        how many triangles and how many ms, for all of them
//   and: &hall the light of the game instead of the photo studio · &old the present mesh beside it · &level=middle|far · &colour=%231e6fb8
//   · &dark another ground · &wire triangles · &mirrored · &turn=<degrees> · &ports where the catalogue has ports, shaft and screw holes
import { ACESFilmicToneMapping, Color, CylinderGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PCFShadowMap,
  PerspectiveCamera, PlaneGeometry, Quaternion, Scene, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { studioLight } from './look.js';
import { canDress, dress, madeBy } from './parts/index.js';
import { Many } from './parts/many.js';
import { loadPresent, presentOf } from './parts/present.js';
import { showInk, stuffMaterial } from './parts/stuff.js';
import { Exposure, photoLight } from './parts/studio.js';

const host = document.getElementById('host'), names = document.getElementById('names'), menu = document.getElementById('menu'),
  say = document.getElementById('say'), ask = new URLSearchParams(location.search);
const entries = await (await fetch('/parts.json')).json(), present = await loadPresent(), byId = new Map(entries.map((e) => [e.id, e])),
  kinds = [...new Set(entries.map((e) => e.kind))].sort();
for (const kind of kinds) {
  const a = document.createElement('a');
  a.href = `?sheet=${kind}${ask.has('only') ? `&only=${ask.get('only')}` : ''}`;
  a.textContent = kind;
  menu.append(a);
}

const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }), scene = new Scene();
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = ask.has('hall') ? 0.85 : 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
renderer.setPixelRatio(devicePixelRatio);
host.append(renderer.domElement); await showInk(renderer);
if (ask.has('wear')) stuffMaterial().userData.u.uWear.value = +ask.get('wear');
const ground = ask.has('dark') ? '#2c2e36' : '#85847f'; scene.background = new Color(ground);
const resize = () => renderer.setSize(host.clientWidth, host.clientHeight); addEventListener('resize', resize); resize();

const hall = ask.has('hall'),
  lighting = (span = 0.3, shadow = 2048) => (hall ? studioLight(renderer, scene, { span, shadow }) : photoLight(renderer, scene)),
  exposure = new Exposure(renderer);
/** One picture into a part of the page: x, y from below, w, h */
const photograph = (cam, light, x, y, w, h, count) => {
  if (!hall) { exposure.take(scene, cam, light, [x, y, w, h], { count }); return; } renderer.setViewport(x, y, w, h);
  renderer.setScissor(x, y, w, h);
  renderer.render(scene, cam);
};

const level = ask.get('level') ?? 'near', colour = ask.get('colour'), mirrored = ask.has('mirrored');
const shown = (entry, at = level) => entry.display?.(at) ?? (at === 'far' ? null : dress(entry, { level: at, colour, mirrored }))
  ?? presentOf(entry, present(entry.id));
const matching = (word) => (word.includes(',') ? word.split(',').map((id) => byId.get(id)).filter(Boolean) : null)
  ?? entries.filter((e) => e.kind === word || e.shape.form === word || e.id.startsWith(word));

/** What the catalogue says about where things are: ports red with the way they look, the shaft or bore blue, the face it is screwed on by green */
function marks(entry) {
  const group = new Group(), r = Math.max(0.35, Math.hypot(...entry.size) * 0.008), put = (colour, at, way, long, wide = r) => {
    const m = new Mesh(new CylinderGeometry(wide / 1000, wide / 1000, long / 1000, 12),
      new MeshBasicMaterial({ color: colour, depthTest: false, transparent: true, opacity: 0.85 })), d = new Vector3(...way).normalize();
    m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d);
    m.position.set(...at).addScaledVector(d, long / 2).multiplyScalar(0.001);
    m.userData.mark = true;
    m.renderOrder = 9;
    group.add(m);
  };
  for (const port of Object.values(entry.ports ?? {})) for (const at of port.padsAt ?? [port.at]) put('#e01818', at, port.dir, r * 14);
  const { axis, mount } = entry;
  if (axis) { put('#1456e0', [axis.at?.[0] ?? 0, axis.from, axis.at?.[2] ?? 0], [0, 1, 0], axis.to - axis.from, r * 0.5); }
  if (mount?.face !== undefined && mount.pcd) for (let k = 0; k < (mount.holes ?? 4); k++) {
    const a = (2 * Math.PI * k) / (mount.holes ?? 4);
    put('#12a24a', [(Math.cos(a) * mount.pcd) / 2, mount.face, (Math.sin(a) * mount.pcd) / 2], [0, mount.side === 'back' ? -1 : 1, 0],
      r * 10);
  }
  return group;
}

/** Lies on z = 0 around its own middle; long shafts lie down, everything stands as it would on a bench */
function standing(entry, display) {
  const group = display.object(), box = { lo: new Vector3(Infinity, Infinity, Infinity), hi: new Vector3(-Infinity, -Infinity, -Infinity) },
    turn = new Quaternion();
  const s = entry.size, flat = ['outrunner', 'inrunner', 'brushedcan'].includes(entry.shape.form)
    || (s[1] < Math.max(s[0], s[2]) * 0.75 && entry.axis && !['softpack', 'ram'].includes(entry.shape.form));
  if (flat) turn.setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);                     // the shaft points up
  if (ask.has('ports')) group.add(marks(entry));
  const outer = new Group(); group.quaternion.copy(turn); outer.add(group); outer.updateMatrixWorld(true);
  group.traverse((o) => {
    if (o.isMesh && !o.userData.mark) {
      const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); box.lo.min(b.min); box.hi.max(b.max);
    }
  });
  const mid = box.lo.clone().add(box.hi).multiplyScalar(0.5); group.position.set(-mid.x, -mid.y, -box.lo.z);
  if (mirrored) outer.scale.x = -1;
  return { node: outer, size: box.hi.clone().sub(box.lo) };
}

function label(text, x, y, bad = false) {
  const s = document.createElement('span');
  s.textContent = text;
  s.style.left = `${x}px`;
  s.style.top = `${y}px`;
  if (bad) s.style.color = '#a11a12';
  names.append(s);
  return s;
}
const table = (size = 30) => {
  const m = new Mesh(new PlaneGeometry(size, size),
    new MeshPhysicalMaterial({ color: ground, roughness: 0.62, envMapIntensity: hall ? 0.7 : 0.25 }));
  m.receiveShadow = true;
  return m;
};

function camera({ fov = 26, near = 0.004, far = 40, aspect = host.clientWidth / host.clientHeight } = {}) {
  const c = new PerspectiveCamera(fov, aspect, near, far); c.up.set(0, 0, 1); return c;
}

// ---------------------------------------------------------------------------------------------------------------

/** Every part in its own frame, drawn as large as the frame allows, with a scale bar of 10 mm */
function sheet(all) {
  const count = +(ask.get('count') ?? 24), page = +(ask.get('page') ?? 1), some = all.slice((page - 1) * count, page * count),
    n = some.length * (ask.has('old') ? 2 : 1), W = host.clientWidth, top = 64, H = host.clientHeight - top;
  let cols = 1; while (Math.ceil(n / cols) * (W / cols) * 0.72 > H) cols++;
  const rows = Math.ceil(n / cols), w = W / cols, h = H / rows, cam = camera({ aspect: w / h }), light = lighting(), floor = table();
  scene.add(floor);
  renderer.setScissorTest(true); renderer.autoClear = false; renderer.setClearColor(ground); renderer.clear(); const missing = [];
  some.flatMap((e) => (ask.has('old') ? [[e, true], [e, false]] : [[e, false]])).forEach(([entry, old], k) => {
    const x = (k % cols) * w, y = top + Math.floor(k / cols) * h, made = !old && (entry.display || canDress(entry)),
      { node, size } = standing(entry, shown(entry, old ? 'far' : level)), r = size.length() / 2;
    if (!made && !old) missing.push(entry.id);
    scene.add(node);
    aim(light, r);
    cam.position.set(-0.42, -0.72, 0.56).normalize().multiplyScalar((r / Math.sin((cam.fov * Math.PI) / 360)) * Math.max(1,
      0.98 / cam.aspect)).add(new Vector3(0, 0, size.z / 2));
    cam.lookAt(0, 0, size.z * 0.46);
    cam.updateMatrixWorld(true);
    cam.near = r * 0.2;
    cam.far = r * 60;
    cam.updateProjectionMatrix();
    photograph(cam, light, x, H + top - y - h, w, h, +(ask.get('shots') ?? 10)); node.removeFromParent();
    const bar = document.createElement('span'), px = (0.01 / (2 * Math.tan((cam.fov * Math.PI) / 360) * cam.position.length())) * h;
    Object.assign(bar.style, { left: `${x + w - 14 - px / 2}px`, top: `${y + h - 30}px`, width: `${px}px`, height: '5px',
      background: '#33353b' });
    names.append(bar);
    label(`${old ? 'before: ' : ''}${entry.id}`, x + w / 2, y + h - 22, !made && !old);
  });
  say.textContent = '';
  console.log(`${some.length} of ${all.length}, ${missing.length} without a display model. The bar is 10 mm.`);
  document.title = 'ready';
}

/** The light belongs to the size of what it lies on, so that shadows are sharp at 5 mm as at 500 */
function aim(light, r) {
  const { key, rim } = light, wide = r * 1.5;
  for (const l of [key, rim, light.dome]) {
    if (!l) continue;
    l.position.normalize().multiplyScalar(r * 6); if (!l.castShadow) continue; const c = l.shadow.camera;
    Object.assign(c, { left: -wide, right: wide, top: wide, bottom: -wide, near: r, far: r * 11 });
    c.updateProjectionMatrix();
    l.shadow.normalBias = r * 0.0025;
    l.shadow.bias = -0.0002;
  }
}

const SIDES = { three: [-0.55, -0.72, 0.5], front: [-0.3, -0.9, 0.3], back: [0.5, 0.75, 0.4], left: [-0.95, -0.1, 0.35],
  right: [0.95, -0.2, 0.35], top: [0.05, -0.3, 0.95], under: [-0.3, -0.5, -0.4], low: [-0.7, -0.7, 0.12] };
function closeUp(entry) {
  const views = (ask.get('views') ?? 'three,back,top').split(','), display = shown(entry), { node, size } = standing(entry, display),
    r = size.length() / 2, light = lighting(0.3, 4096), floor = table(), n = views.length;
  if (views.some((v) => v === 'under')) floor.visible = false; aim(light, r); node.rotation.z = ((+ask.get('turn') || 0) * Math.PI) / 180;
  if (ask.has('wire')) node.traverse((o) => { if (o.isMesh) o.material = new MeshBasicMaterial({ wireframe: true, color: '#22252c' }); });
  const all = [node];
  if (ask.has('old')) {
    const o = standing(entry, shown(entry, 'far')).node; o.position.x = size.x * 1.25; node.position.x = -size.x * 0; all.push(o);
  }
  scene.add(floor, ...all); renderer.setScissorTest(true);
  const from = +(ask.get('d') ?? 100) / 1000, focus = new Vector3(...(ask.get('at') ?? '0,0,0').split(',').map((x) => +x / 1000));
  const draw = () => views.forEach((name, k) => {
    const W = host.clientWidth / n, cam = camera({ aspect: W / host.clientHeight, fov: +(ask.get('fov') ?? 34), near: 0.003 }),
      way = new Vector3(...(SIDES[name] ?? SIDES.three)).normalize(), mid = new Vector3(0, 0, size.z / 2).add(focus);
    const out = ask.has('d') ? from + Math.min(r, Math.abs(way.x) * size.x / 2 + Math.abs(way.y) * size.y / 2
      + Math.abs(way.z) * size.z / 2) * (ask.has('at') ? 0 : 1) : (r / Math.sin((cam.fov * Math.PI) / 360)) * Math.max(0.74,
      0.78 / cam.aspect);
    cam.position.copy(way).multiplyScalar(out).add(mid); cam.lookAt(mid); cam.updateMatrixWorld(true);
    photograph(cam, light, k * W, 0, W - 2, host.clientHeight, +(ask.get('count') ?? 14));
  });
  draw();
  say.textContent = `${entry.name} · ${Math.round(display.triangles)} triangles${madeBy(entry) ? ` · ${madeBy(entry)}` : ', no display model yet'}`;
  menu.style.display = 'none';
  document.title = 'ready';
  window.draw = draw;
  window.lab = { scene, node, renderer, light };
}

/** Several parts side by side, all from the same distance, as somebody sees them who leans over the bench */
function closeSheet(list) {
  const n = list.length, W = host.clientWidth, H = host.clientHeight, light = lighting(0.3, 4096), floor = table(), d = +(ask.get('d') ?? 100) / 1000;
  let cols = 1; while (Math.ceil(n / cols) * (W / cols) * 0.7 > H) cols++;
  const w = W / cols, h = H / Math.ceil(n / cols), cam = camera({ aspect: w / h, fov: +(ask.get('fov') ?? 34), near: 0.003 });
  scene.add(floor); renderer.setScissorTest(true); menu.style.display = 'none';
  list.forEach((word, k) => {
    const [id, view = 'three', at] = word.split(':'), entry = byId.get(id), { node, size } = standing(entry, shown(entry)), r = size.length() / 2,
      way = new Vector3(...SIDES[view]).normalize(), x = (k % cols) * w, y = Math.floor(k / cols) * h,
      mid = new Vector3(0, 0, size.z / 2).add(new Vector3(...(at ?? '0/0/0').split('/').map((v) => v / 1000)));
    aim(light, Math.min(r, 0.12)); floor.visible = view !== 'under'; scene.add(node);
    const out = at ? d : d + Math.min(r, Math.abs(way.x) * size.x / 2 + Math.abs(way.y) * size.y / 2 + Math.abs(way.z) * size.z / 2);
    cam.position.copy(way).multiplyScalar(out).add(mid); cam.lookAt(mid); cam.updateMatrixWorld(true);
    photograph(cam, light, x, H - y - h, w - 2, h - 2, +(ask.get('count') ?? 12)); node.removeFromParent();
    label(`${id} ${view}`, x + w / 2, y + h - 20);
  });
  say.textContent = ''; document.title = 'ready';
}

function walk(some) {
  const cam = camera({ fov: 32 }), light = lighting(0.4, 4096), controls = new OrbitControls(cam, renderer.domElement); scene.add(table());
  let x = 0, y = 0, deep = 0, most = 0;
  const wide = Math.sqrt(some.reduce((a, e) => a + e.size[0] * Math.max(e.size[1], e.size[2]), 0)) * 0.0022 + 0.05;
  for (const entry of some) {
    if (!entry) continue; const list = ask.has('old') ? ['far', level] : [level];
    for (const at of list) {
      const { node, size } = standing(entry, shown(entry, at));
      if (x + size.x > wide && x > 0) { x = 0; y += deep + 0.018; deep = 0; } node.position.set(x + size.x / 2, y + size.y / 2, 0);
      scene.add(node);
      x += size.x + 0.018;
      deep = Math.max(deep, size.y);
      most = Math.max(most, x);
    }
  }
  const mid = new Vector3(most / 2, (y + deep) / 2, 0.01), r = Math.max(most, y + deep) / 2;
  scene.children.forEach((o) => { if (o.isGroup) o.position.sub(new Vector3(mid.x, mid.y, 0)); });
  aim(light, r * 1.2 + 0.02);
  controls.target.set(0, 0, 0.01);
  cam.position.set(-r * 0.5, -r * 1.9 - 0.05, r * 1.7 + 0.05);
  controls.update();
  controls.minDistance = 0.03;
  const each = () => {
    cam.aspect = host.clientWidth / host.clientHeight; cam.updateProjectionMatrix(); controls.update(); renderer.render(scene, cam);
  };
  renderer.setAnimationLoop(each); document.title = 'ready'; window.lab = { cam, controls, scene, renderer };
}

/** Bins on boards, as the store has them: what does it cost? */
function shelf(count) {
  const many = new Many({ present, pieces: count }), cam = camera({ fov: 40 }),
    light = studioLight(renderer, scene, { span: 1.2, shadow: 2048 }), m = new Matrix4();
  aim(light, 1.6);
  scene.add(table(), many.mesh);
  const small = entries.filter((e) => Math.max(...e.size) < 160), across = Math.ceil(Math.sqrt(count * 2.2));
  for (let k = 0; k < count; k++) {
    const e = small[k % small.length];
    many.add(e, m.makeTranslation(((k % across) - across / 2) * 0.1, Math.floor(k / across) * 0.1, e.size[2] / 2000));
  }
  let t = 0, frames = 0, worst = 0, last = performance.now(); const goal = new Vector3();
  renderer.setAnimationLoop(() => {
    const now = performance.now(); if (frames++ > 5) worst = Math.max(worst, now - last); last = now; if (ask.has('walk')) t += 0.004;
    cam.aspect = host.clientWidth / host.clientHeight;
    cam.updateProjectionMatrix();
    const x = Math.sin(t * 3) * across * 0.04;
    cam.position.set(x, -0.55, 0.42);
    goal.set(x, 0.1, 0);
    cam.lookAt(goal);
    cam.updateMatrixWorld(true);
    many.update(cam); renderer.info.reset(); renderer.render(scene, cam);
    const levels = {};
    many.pieces.forEach((p) => p && (levels[p.level] = (levels[p.level] ?? 0) + 1));
    say.textContent = `${count} parts, ${renderer.info.render.calls} draw calls with shadows, ${Math.round(renderer.info.render.triangles / 1000)}k triangles, ${JSON.stringify(levels)}, longest picture ${worst.toFixed(0)} ms`;
    if (frames === 80) { console.log(say.textContent); if (!ask.has('walk')) renderer.setAnimationLoop(null); document.title = 'ready'; }
  });
  window.lab = { many, cam, renderer };
}

/** Counts, times and sizes of everything, as text: console.table for a script to read */
function list() {
  const out = []; for (const e of matching(ask.get('list') || '').length ? matching(ask.get('list')) : entries) {
    if (!canDress(e)) continue; const row = { id: e.id };
    for (const at of ['near', 'middle']) {
      const t = performance.now(), d = dress(e, { level: at });
      row[at] = d ? Math.round(d.triangles) : 'none';
      row[`${at} ms`] = +(performance.now() - t).toFixed(1);
    }
    out.push(row);
  }
  window.answer = out;
  say.style.cssText = 'bottom:auto;top:90px;font:12px monospace';
  say.textContent = out.map((r) => Object.values(r).join('\t')).join('\n');
  console.log(JSON.stringify(out));
  document.title = 'ready';
}

if (ask.has('sampler')) sheet((await import('./parts/sampler.js')).samples(ask.get('sampler')));
else if (ask.has('sheet')) sheet(matching(ask.get('sheet')));
else if (ask.has('near')) closeUp(byId.get(ask.get('near')));
else if (ask.has('close')) closeSheet(ask.get('close').split(','));
else if (ask.has('list')) list();
else if (ask.has('shelf')) shelf(+ask.get('shelf') || 400);
else if (ask.has('store')) (await import('./parts-store.js')).show({ ask, renderer, scene, entries, present, table, say, aim,
  light: studioLight(renderer, scene, { span: 4, shadow: 2048 }) });
else if (ask.has('robot')) (await import('./parts-robot.js')).show({ ask, renderer, scene, camera, table, say, photograph, host,
  light: lighting, shown: aim, label });
else walk(ask.has('id') ? ask.get('id').split(',').map((id) => byId.get(id)) : matching(ask.get('kind') ?? 'motor'));
