// A page for the people who build Kerf: a board of every material side by side, wires and joints up close, and any tape file played in the box.
//   lab.html?board · ?parts · ?robot[=tape address, or else two robots of the house] · ?tape=<address of a tape>[&t=12][&paused]
import { ACESFilmicToneMapping, Color, ExtrudeGeometry, CylinderGeometry, Mesh, MeshPhysicalMaterial, Path, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, Shape, Vector2, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildModel, studioLight } from './look.js';
import { LOOKS } from './look/surface.js';

const host = document.getElementById('host'), ask = new URLSearchParams(location.search);

function stage({ eye = [0.1, -0.75, 0.62], at = [0, 0, 0], fov = 32 } = {}) {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 0.85;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  host.append(renderer.domElement);
  const scene = new Scene(), camera = new PerspectiveCamera(fov, 1, 0.01, 50);
  scene.background = new Color('#20222b');
  camera.up.set(0, 0, 1); camera.position.fromArray(eye);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.fromArray(at); controls.update();
  studioLight(renderer, scene);
  const table = new Mesh(new PlaneGeometry(6, 6), new MeshPhysicalMaterial({ color: '#33363f', roughness: 0.7 }));
  table.receiveShadow = true; scene.add(table);
  const size = () => { renderer.setSize(host.clientWidth, host.clientHeight); renderer.setPixelRatio(devicePixelRatio); camera.aspect = host.clientWidth / host.clientHeight; camera.updateProjectionMatrix(); };
  addEventListener('resize', size); size();
  const each = [], look = (from, to) => { camera.position.fromArray(from); controls.target.fromArray(to); controls.update(); };
  let last = performance.now();
  renderer.setAnimationLoop((now) => { const dt = Math.min(0.05, (now - last) / 1000); last = now; each.forEach((f) => f(dt, now / 1000)); renderer.render(scene, camera); });
  return { renderer, scene, camera, controls, each, look, table };
}

const plain = (geometry, fresh = null) => {
  const position = geometry.attributes.position, index = geometry.index?.array ?? Uint32Array.from({ length: position.count }, (_, k) => k);
  const mesh = { v: new Float32Array(position.array), i: new Uint32Array(index) };
  if (fresh) mesh.fresh = Uint8Array.from({ length: mesh.i.length / 3 }, (_, t) => { const c = [0, 1, 2].map((a) => (position.array[mesh.i[t * 3] * 3 + a] + position.array[mesh.i[t * 3 + 1] * 3 + a] + position.array[mesh.i[t * 3 + 2] * 3 + a]) / 3); return fresh(c) ? 1 : 0; });
  return mesh;
};

function samplePlate(x, y, t = 9) {                         // a plate with a hole, a rounded end and a bite out of one side
  const s = new Shape().moveTo(-34, -22).lineTo(4, -22).absarc(14, -23, 10, Math.PI, 0, true).lineTo(34, -22).lineTo(34, 12).absarc(24, 12, 10, 0, Math.PI / 2).lineTo(-34, 22).closePath();
  s.holes.push(new Path().absarc(-20, 6, 7, 0, Math.PI * 2), new Path().absarc(-20, -13, 2.6, 0, Math.PI * 2));
  const g = new ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 20 }).translate(x, y, 0.02);
  return plain(g, (c) => Math.hypot(c[0] - x - 14, c[1] - y + 23) < 10.4 && c[2] > 0.4 && c[2] < t - 0.4);
}

function board() {
  const items = [], cols = 7, colours = { abs: '#c9cbd0', tpu: '#d9480f', pla: '#2f6fd0', nylon: null, vinyl: '#c4161c', foam: '#3c5a8a' };
  const looks = LOOKS.filter((l) => !['flux', 'gold', 'solder', 'zinc', 'chrome', 'shrink'].includes(l));
  const add = (id, look, mesh, extra = {}) => items.push({ id, name: id, kind: 'part', use: id, link: 0, material: look, look, colour: null, finish: 'raw', mass: 0.1, on: null, plan: [], mesh, ...extra });
  looks.forEach((look, k) => {
    const x = ((k % cols) - (cols - 1) / 2) * 86, y = (1.5 - Math.floor(k / cols)) * 84;
    add(look, look, samplePlate(x, y), { colour: colours[look] ?? null });
    add(look + '_rod', look, plain(new CylinderGeometry(8, 8, 46, 48).rotateZ(Math.PI / 2).translate(x - 8, y + 33, 8)), { kind: 'shaft', colour: colours[look] ?? null });
  });
  const y = -2.5 * 84;
  [['painted steel', 'steel-ground', '#d9480f', 'painted'], ['painted aluminium', 'aluminium', '#23297a', 'painted'], ['anodised', 'aluminium', '#1e6fb8', 'anodised'], ['anodised black', 'aluminium', '#1c1d20', 'anodised'], ['painted white', 'aluminium', '#f1f0ea', 'painted'], ['black uhmw', 'uhmw', '#1b1b1d', 'raw'], ['clear, tinted', 'polycarbonate', '#e08a4a', 'raw']]
    .forEach(([id, look, colour, finish], k) => { const x = (k - 3) * 86; add(id, look, samplePlate(x, y), { colour, finish }); add(id + '_rod', look, plain(new CylinderGeometry(8, 8, 46, 48).rotateZ(Math.PI / 2).translate(x - 8, y + 33, 8)), { kind: 'shaft', colour, finish }); });
  return { name: 'board', paint: {}, links: [{ id: 'frame', parent: -1, type: 'frame', at: [0, 0, 0] }], items, bolts: [], wires: [], loops: [], welds: [] };
}

function parts() {
  const items = [], wires = [], bolts = [], loops = [], links = [{ id: 'frame', parent: -1, type: 'frame', at: [0, 0, 0] }, { id: 'spin', parent: 0, type: 'spin', at: [150, 110, 22], axis: [0, 0, 1] }];
  const block = (id, x, y, w, d, h, look, extra = {}) => items.push({ id, name: id, kind: 'part', use: id, link: 0, material: look, look, colour: null, finish: 'raw', mass: 0.1, on: null, plan: [], mesh: plain(new ExtrudeGeometry(new Shape([new Vector2(-w / 2, -d / 2), new Vector2(w / 2, -d / 2), new Vector2(w / 2, d / 2), new Vector2(-w / 2, d / 2)]), { depth: h, bevelEnabled: false }).translate(x, y, 0)), ...extra });
  block('plate', 0, 150, 420, 60, 6, 'aluminium'); block('left', -170, 0, 60, 230, 14, 'abs', { colour: '#0d4d38', kind: 'esc', name: 'dual 30 A controller' }); block('right', 170, -20, 60, 190, 14, 'steel-stainless');
  ['M2', 'M3', 'M4', 'M5', 'M6', 'M8', 'M10', 'M12'].forEach((size, k) => bolts.push({ item: 'plate', to: 'plate', size, at: [-180 + k * 24, 150, 6], dir: [0, 0, -1], length: 16 }));
  bolts.push(...[0, 1, 2, 3].map((k) => ({ item: 'plate', to: 'plate', size: 'M5', grade: 'ti', at: [30 + k * 20, 150, 6], dir: [0, 0, -1], length: 16 })));
  const wire = (id, kind, awg, od, y, ends, extra = {}) => {
    const n = { power: 2, phase: 3, signal: 3, hose: 1 }[kind], colours = { power: ['#c4161c', '#141414'], phase: ['#1c1c1c', '#c4161c', '#e0b400'], signal: ['#5a3a1e', '#c4161c', '#e07b16'], hose: ['#1f4fa8'] }[kind], path = [];
    for (let k = 0; k <= 30; k++) { const u = k / 30; path.push([-138 + 276 * u, y + Math.sin(u * 9 + y) * 7 * Math.sin(u * Math.PI), 9 + Math.sin(u * Math.PI) * 13]); }
    wires.push({ id, kind, awg, od, conductors: n, colours, path, sleeve: null, ties: [], slack: 12, ends: [{ type: ends[0], at: path[0], dir: [1, 0, 0], strain: true }, { type: ends[1], at: path[30], dir: [-1, 0, 0], strain: false }], ...extra });
  };
  wire('xt90', 'power', 10, 5.5, 100, ['xt90', 'solder']); wire('xt60', 'power', 12, 4.5, 76, ['xt60', 'screw'], { ties: [[0, 76, 20]] }); wire('xt30', 'power', 16, 3, 54, ['xt30', 'crimp']);
  wire('phase', 'phase', 14, 3.5, 30, ['bullet4', 'solder']); wire('big', 'phase', 10, 5.5, 4, ['bullet55', 'solder']); wire('signal', 'signal', 26, 1.3, -20, ['servo', 'servo']); wire('jst', 'signal', 26, 1.3, -36, ['jst', 'jst']);
  wire('braid', 'power', 12, 4.5, -56, ['solder', 'solder'], { sleeve: 'braid' }); wire('spiral', 'power', 12, 4.5, -76, ['solder', 'solder'], { sleeve: 'spiral' }); wire('silicone', 'power', 12, 4.5, -96, ['solder', 'solder'], { sleeve: 'silicone' }); wire('hose', 'hose', 'hose', 6, -112, ['push', 'push']);
  return { name: 'parts', paint: {}, com: [0, 0, 10], links, items, bolts, wires, loops, welds: [{ item: 'plate', path: [[118, 122, 6], [200, 122, 6]] }] };
}

async function readHead(address) {
  const response = await fetch(address), reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let text = '';
  while (!text.includes('\n')) { const { value, done } = await reader.read(); if (done) break; text += value; }
  reader.cancel();
  return JSON.parse(text.split('\n')[0]);
}

async function robots(address) {
  const s = stage({ eye: [0.62, -0.75, 0.5], at: [0, 0, 0.05], fov: 34 }), models = address ? (await readHead(address)).robots : await Promise.all(['house-rolling-pin', 'house-clothes-horse'].map(async (id) => (await fetch(`/robot/${id}`)).json()));
  const made = models.map((m, k) => { const it = buildModel(m); it.group.position.set(0, (k - 0.5) * -0.62, -(m.min?.[2] ?? 0) / 1000); s.scene.add(it.group); return it; });
  const state = { speed: 0, angle: 0, swing: true };
  s.each.push((dt) => made.forEach((it) => {
    state.angle += state.speed * dt;
    for (const l of it.linkList) if (l.type === 'spin') it.setSpin(l.id, state.angle, state.speed);
    if (state.swing) it.update(dt);
  }));
  window.lab = { ...s, robots: made, state, Vector3 };
}

async function tape(address) {
  const { Arena } = await import('./arena.js');
  const arena = new Arena(host, { onEnd: (r) => { window.ended = r; }, onSkip: () => { window.skipped = true; } });
  // for looking at one moment: stops the clock and works its way to it picture by picture. shot: make the camera use this one
  window.lab = { arena, still(t, { from = 0.6, shot = null, real = 1 / 60 } = {}) {
    arena.renderer.setAnimationLoop(null); if (arena.phase === 'intro') arena.go(); arena.seek(t - from); if (shot) { arena.director.cut(shot, arena.t); arena.director.choose = () => {}; }
    document.querySelectorAll('.lab-strip').forEach((x) => x.remove()); let n = 0; while (arena.t < t && n++ < 900) arena.advance(real); arena.hud.root.classList.remove('near'); return arena.t;
  }, strip(times, { cols = 4, from = 0.9, shot = null, real = 1 / 60, wide = 1600, words = '' } = {}) {      // several moments side by side in one picture, worked out in one go
    const { arena } = this, draw = arena.picture, sheet = document.createElement('canvas'), g = sheet.getContext('2d'), w = Math.round(wide / cols), h = Math.round((w * arena.high) / arena.wide); sheet.width = w * cols; sheet.height = h * Math.ceil(times.length / cols);
    arena.renderer.setAnimationLoop(null); if (arena.phase === 'intro') arena.go(); arena.seek(times[0] - from); if (shot) { arena.director.cut(shot, arena.t); arena.director.choose = () => {}; }
    times.forEach((t, k) => {
      if (t - arena.t > 3) arena.seek(t - from);
      for (let n = 0; arena.t < t - 1e-4 && n < 1500; n++) { arena.picture = arena.t + 0.03 < t ? () => { arena.scene.updateMatrixWorld(); arena.room.marks.flush(); } : draw; arena.advance(real); }
      arena.picture = draw; arena.picture(real); g.drawImage(arena.renderer.domElement, (k % cols) * w, Math.floor(k / cols) * h, w, h);
      g.font = '600 13px sans-serif'; g.fillStyle = '#fff'; g.fillText(`${arena.t.toFixed(3)} s  ${words}`, (k % cols) * w + 8, Math.floor(k / cols) * h + 18);
    });
    Object.assign(sheet.style, { position: 'fixed', left: 0, top: 0, zIndex: 99, width: `${sheet.width}px` }); document.body.append(sheet); document.querySelectorAll('.lab-strip').forEach((x) => x.remove()); sheet.className = 'lab-strip'; return arena.t;
  }, around(t, views, { cols = 2, wide = 1600, plain = true } = {}) {      // one moment from several places, to see what is on the machines: views [{ side, item, turn, lift (degrees), far (m), fov }]
    const sheet = document.createElement('canvas'), g = sheet.getContext('2d'), w = Math.round(wide / cols), h = Math.round((w * arena.high) / arena.wide); sheet.width = w * cols; sheet.height = h * Math.ceil(views.length / cols);
    arena.renderer.setAnimationLoop(null); if (arena.phase === 'intro') arena.go(); arena.seek(t); if (plain) arena.effects.group.visible = false;
    views.forEach((v, k) => {
      const { camera, director } = arena, f = arena.fighters[v.side ?? 0], at = v.at ? new Vector3().fromArray(v.at) : v.item ? f.itemAt(v.item, new Vector3()) : f.at.clone(), a = (v.turn ?? 0) * Math.PI / 180, b = (v.lift ?? 25) * Math.PI / 180, far = v.far ?? 1; camera.fov = v.fov ?? 30; camera.updateProjectionMatrix();
      camera.position.set(at.x + Math.cos(a) * Math.cos(b) * far, at.y + Math.sin(a) * Math.cos(b) * far, at.z + Math.sin(b) * far); camera.lookAt(at); camera.updateMatrixWorld(); director.focus = far; arena.picture(0.016); arena.picture(0.016); g.drawImage(arena.renderer.domElement, (k % cols) * w, Math.floor(k / cols) * h, w, h);
    });
    arena.effects.group.visible = true; Object.assign(sheet.style, { position: 'fixed', left: 0, top: 0, zIndex: 99, width: `${sheet.width}px` }); document.body.append(sheet); document.querySelectorAll('.lab-strip').forEach((x) => x.remove()); sheet.className = 'lab-strip'; return arena.t;
  }, run(seconds, real = 1 / 60) { arena.renderer.setAnimationLoop(null); const t0 = performance.now(); let n = 0; for (let k = 0; k < seconds / real; k++, n++) arena.advance(real); arena.renderer.getContext().finish(); return (performance.now() - t0) / n; } };
  if (ask.has('quality')) arena.setQuality(ask.get('quality'));
  await arena.play(address, { live: ask.has('live') });
}

document.getElementById('file').addEventListener('change', async (e) => {
  let blob = e.target.files[0];
  if (!blob) return;
  if (/gz$|tape$/.test(blob.name)) blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob();
  host.replaceChildren(); await tape(URL.createObjectURL(blob));
});

if (ask.has('board') || !location.search) { const s = stage({ eye: [0.0, -0.5, 0.52], at: [0, -0.045, 0], fov: 42 }), it = buildModel(board()); s.scene.add(it.group); window.lab = { ...s, it }; }
else if (ask.has('parts')) { const s = stage({ eye: [0.02, -0.36, 0.42], at: [0, 0.02, 0], fov: 38 }), it = buildModel(parts()); s.scene.add(it.group); s.each.push((dt) => window.lab.swing && it.update(dt)); window.lab = { ...s, it, swing: false }; }
else if (ask.has('robot')) robots(ask.get('robot'));
else tape(ask.get('tape'));
