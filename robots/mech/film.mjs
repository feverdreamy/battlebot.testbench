// Eight moments side by side: a page with everything in it, for tools/shot.mjs.
//   marks.mjs … --film   writes r3/mech-b/film-<design>-<mark>.json    node robots/mech/film.mjs <that name> [--follow] makes the page beside it
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { robotOf } from './store.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), DIR = path.resolve(here, '../../../r3/mech-b');
const [name] = process.argv.slice(2), film = JSON.parse(fs.readFileSync(path.join(DIR, `film-${name}.json`), 'utf8')), { robot } = await robotOf(film.design);
const items = robot.items.filter((i) => i.mesh).map((i) => ({ b: i.link, c: i.colour ?? null, m: i.material ?? '', k: i.kind, p: [...i.mesh.v].map((x) => Math.round(x * 10) / 10), t: [...i.mesh.i] }));
const source = `
import * as THREE from 'three';
const { items, film } = window.DATA, n = film.frames.length, W = innerWidth, H = innerHeight, r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(W, H); r.setScissorTest(true); document.body.appendChild(r.domElement);
const look = { rubber: '#1d1f22', al7075: '#c4c8cc', al6061: '#9aa3ab', pacf: '#2b2f36', s7: '#8a8f98' }, kinds = { servo: '#33507a', battery: '#2f7a3a', receiver: '#1f6b4a', bec: '#444', switch: '#a33' };
const paint = film.paint, geos = items.map((i) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(i.p.map((x) => x / 1000), 3)); g.setIndex(i.t); const f = g.toNonIndexed(); f.computeVertexNormals(); return f; });
const mats = items.map((i) => new THREE.MeshStandardMaterial({ color: kinds[i.k] ?? (paint[i.c] ?? (i.c && i.c[0] === '#' ? i.c : look[i.m] ?? '#b0b4b8')), roughness: 0.6, metalness: 0.25 }));
film.frames.forEach((f, k) => {
  const s = new THREE.Scene(); s.background = new THREE.Color(k % 2 ? '#e9e6df' : '#efece6');
  s.add(new THREE.HemisphereLight('#ffffff', '#8c8676', 1.6)); const sun = new THREE.DirectionalLight('#fff4e0', 2.4); sun.position.set(1.5, -3, 4); s.add(sun);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: '#c9c3b6', roughness: 1 })); s.add(floor);
  const grid = new THREE.GridHelper(20, 80, '#8f887a', '#a8a193'); grid.rotation.x = Math.PI / 2; grid.position.z = 0.001; s.add(grid);
  const bodies = f.bodies.map(([p, q]) => { const g = new THREE.Group(); g.position.set(...p); g.quaternion.set(...q); s.add(g); return g; });
  items.forEach((i, j) => { if (bodies[i.b]) bodies[i.b].add(new THREE.Mesh(geos[j], mats[j])); });
  for (const b of film.boxes ?? []) { const m = new THREE.Mesh(new THREE.BoxGeometry(...b.size), new THREE.MeshStandardMaterial({ color: '#7c5a3a' })); m.position.set(...b.at); s.add(m); }
  const at = film.follow ? [f.com[0], f.com[1]] : film.centre, h = film.high, cam = new THREE.PerspectiveCamera(24, (W / n) / (H - 40), 0.05, 50), a = film.angle * Math.PI / 180, d = film.far;
  cam.up.set(0, 0, 1); cam.position.set(at[0] + d * Math.cos(a), at[1] + d * Math.sin(a), h + 0.28 * d); cam.lookAt(at[0], at[1], h);
  const x = Math.round((k * W) / n), w = Math.round(((k + 1) * W) / n) - x; r.setViewport(x, 0, w, H - 40); r.setScissor(x, 0, w, H - 40); r.render(s, cam);
  const l = document.createElement('div'); l.textContent = f.label; l.style.cssText = 'position:absolute;top:0;height:40px;line-height:40px;font:600 17px/40px system-ui;text-align:center;color:#222;left:' + x + 'px;width:' + w + 'px'; document.body.appendChild(l);
});
document.title = 'ready';`;
const out = await esbuild.build({ stdin: { contents: source, resolveDir: path.join(here, '../..'), loader: 'js' }, bundle: true, minify: true, write: false, format: 'iife' });
const page = path.join(DIR, `film-${name}.html`);
fs.writeFileSync(page, `<!doctype html><meta charset="utf-8"><title>…</title><style>body{margin:0;background:#fff;overflow:hidden}canvas{display:block;position:absolute;top:40px}</style><body><script>window.DATA=${JSON.stringify({ items, film: { paint: robot.design?.paint ?? {}, ...film } })}</script><script>${out.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script>`);
console.log(page, Math.round(fs.statSync(page).size / 1024), 'KB');
process.exit(0);
