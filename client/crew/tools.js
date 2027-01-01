// The tools of the crew: what they look like and how a hand holds them.
//
// A tool is modelled round the point where it works: that point is the origin, and the tool pushes toward -Z (so it stands up
// along +Z). Where there is a handle to one side it goes along +Y, and whoever uses the tool turns +Y toward themselves.
//
// hold says how a hand takes it: { how, at, … } in the tool's own metres
//   pen      at, way (from the tip to the tail)       between finger and thumb, like a pencil
//   pistol   at, up (where the fingers point), th (where the thumb is), thick     a handle with a switch
//   bar      at, rod (along the handle, toward the thumb), thick                  a fist round a handle
//   pinch    at, up (where the fingers point), palm                              between two fingertips
//   flat     at, up, palm                                                        the palm lies against it
// second is the same for the other hand. rest is how it stands in the tool box: how deep, and how far the slot is from the next one.
import { CanvasTexture, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { Shapes } from './shapes.js';
import { TOOLFIT } from './sizes.js';
import * as pages from './pages.js';

const TAU = Math.PI * 2;
const S = () => new Shapes();
const circle = (r, n = 24, x = 0, y = 0, from = 0, arc = TAU) => Array.from({ length: n }, (_, i) => [x + r * Math.cos(from + (i / n) * arc), y + r * Math.sin(from + (i / n) * arc)]);
const hexagon = (r) => Array.from({ length: 6 }, (_, i) => [r * Math.cos((i * TAU) / 6), r * Math.sin((i * TAU) / 6)]);

// ---- soldering

function iron() {
  const p = S();
  p.rod('copper', [0, 0, 0], [0, 0, 0.012], 0.0009, 0.0028).rod('steel', [0, 0, 0.012], [0, 0, 0.05], 0.0036);
  p.turned('brushed', [[0.0036, 0], [0.0062, 0.003], [0.0066, 0.012], [0.009, 0.014], [0.0095, 0.018], [0, 0.0181]], [0, 0, 0.046]);
  p.turned('blue', [[0.006, 0], [0.0102, 0.004], [0.0108, 0.03], [0.0096, 0.05], [0.0104, 0.09], [0.0078, 0.104], [0, 0.1045]], [0, 0, 0.062]);
  for (let i = 0; i < 6; i++) p.ring('rubber', [0, 0, 0.072 + i * 0.0052], 0.0104, 0.0018);
  p.ball('amber', [0, 0.0098, 0.13], 0.0022).rod('rubber', [0, 0, 0.166], [0, 0, 0.188], 0.0052, 0.0034);
  return p.done('iron');
}

function solderwire() {
  const p = S();
  p.tube('chrome', [[0, 0, 0], [0, 0.0006, 0.045], [0, 0.0015, 0.085], [0, 0.004, 0.125], [0.004, 0.018, 0.16], [0, 0.034, 0.167]], 0.0013, 8);
  for (let i = 0; i < 5; i++) p.ring('chrome', [0.002 * (i % 2), 0.040 + 0.001 * i, 0.153], 0.0155 + 0.0009 * i, 0.0014, [0.25 * (i - 2) * 0.35, Math.PI / 2, 0]);
  return p.done('solder');
}

// ---- turning things

function driver() {
  const p = S(), spin = S();
  spin.rod('steel', [0, 0, 0], [0, 0, 0.03], 0.0024, 0.0034, 6).turned('dark', [[0.004, 0], [0.0088, 0.003], [0.0118, 0.02], [0.0124, 0.03], [0, 0.0301]], [0, 0, 0.024]);
  for (let i = 0; i < 8; i++) spin.block('gun', [0.0118 * Math.cos(i * TAU / 8), 0.0118 * Math.sin(i * TAU / 8), 0.044], [0.0022, 0.0022, 0.014], 0.001, [0, 0, i * TAU / 8]);
  p.turned('grip', [[0.0125, 0], [0.0175, 0.003], [0.0195, 0.012], [0.0205, 0.02], [0, 0.0201]], [0, 0, 0.054]);
  p.turned('teal', [[0.0205, 0], [0.023, 0.006], [0.0235, 0.05], [0.0215, 0.062], [0.016, 0.068], [0, 0.069]], [0, 0, 0.072]);
  p.ring('grip', [0, 0, 0.104], 0.0235, 0.0016).block('white', [0.0232, 0, 0.112], [0.001, 0.018, 0.03], 0.0004).block('white', [-0.0232, 0, 0.112], [0.001, 0.018, 0.03], 0.0004);
  for (let i = -2; i < 3; i++) p.block('rubber', [i * 0.0062, 0, 0.1405], [0.003, 0.02, 0.002], 0.0006);
  // the handle, a little tilted, with the battery at its foot
  p.frame([0, 0.062, 0.115], [-0.17, 0, 0]);
  p.block('teal', [0, -0.012, 0], [0.027, 0.07, 0.031], 0.012).block('grip', [0, 0.004, 0.0035], [0.0295, 0.068, 0.031], 0.0125);
  p.block('grip', [0, 0.04, -0.004], [0.034, 0.016, 0.05], 0.007).block('rubber', [0, 0.056, -0.004], [0.04, 0.022, 0.062], 0.006).block('teal', [0, 0.0555, -0.0325], [0.024, 0.012, 0.008], 0.003);
  p.block('red', [0, -0.022, -0.0195], [0.012, 0.026, 0.011], 0.0045).ball('led', [0, 0.046, -0.029], 0.0018);
  const tool = p.done('driver'), turning = spin.done('bit');
  tool.add(turning);
  tool.userData = { spin: turning };
  return tool;
}

function hexkey() {
  const p = S();
  p.tube('black', [[0, 0, 0], [0, 0, 0.012], [0, 0.0005, 0.021], [0, 0.006, 0.0265], [0, 0.018, 0.027], [0, 0.05, 0.027], [0, 0.092, 0.027]], 0.0027, 6);
  p.rod('red', [0, 0.036, 0.027], [0, 0.084, 0.027], 0.0048, 0.0048, 14);
  return p.done('hexkey');
}

// For screws deep between the parts: the hand stays outside
function longkey() {
  const p = S();
  p.tube('black', [[0, 0, 0], [0, 0, 0.012], [0, 0.0005, 0.021], [0, 0.006, 0.0265], [0, 0.018, 0.027], [0, 0.09, 0.027], [0, 0.182, 0.027]], 0.0027, 6);
  p.rod('red', [0, 0.126, 0.027], [0, 0.174, 0.027], 0.0048, 0.0048, 14);
  return p.done('longkey');
}

function spanner() {
  const p = S(), jaw = 0.0072, head = 0.0135;
  const open = [[jaw, -0.0125], [jaw, 0.0035], [-jaw, 0.0035], [-jaw, -0.0125], [-head * 0.95, -0.006], [-head, 0.004], [-0.008, 0.0125], [-0.0046, 0.018], [0.0046, 0.018], [0.008, 0.0125], [head, 0.004], [head * 0.95, -0.006]];
  p.plate('chrome', open, 0.0046, [0, 0, 0.0006], null, 0.0008).block('chrome', [0, 0.062, 0.003], [0.0092, 0.098, 0.0042], 0.002).block('dark', [0, 0.062, 0.0051], [0.0042, 0.07, 0.0005], 0.0002);
  p.ring('chrome', [0, 0.119, 0.003], 0.0086, 0.0034);
  return p.done('spanner');
}

// ---- hitting, cutting, prying

function hammer() {
  const p = S();
  p.turned('steel', [[0, 0], [0.0118, 0.0004], [0.0132, 0.003], [0.0132, 0.011], [0.0095, 0.016], [0.0095, 0.022]], [0, 0, 0]).block('dark', [0, 0, 0.034], [0.023, 0.024, 0.027], 0.0045);
  p.turned('dark', [[0.0095, 0], [0.0088, 0.006], [0.0112, 0.012], [0.0098, 0.018], [0, 0.0215]], [0, 0, 0.0455]);
  p.rod('ash', [0, -0.012, 0.034], [0, 0.09, 0.034], 0.0072, 0.0078).rod('ash', [0, 0.09, 0.034], [0, 0.205, 0.034], 0.0078, 0.0104).ball('ash', [0, 0.205, 0.034], 0.0104);
  p.rod('red', [0, 0.196, 0.034], [0, 0.2, 0.034], 0.0109);
  return p.done('hammer');
}

function file() {
  const p = S();
  p.block('gun', [0, -0.005, 0.0025], [0.0165, 0.135, 0.0044], 0.0008);
  for (let i = 0; i < 26; i++) p.box('black', [0, -0.068 + i * 0.0049, 0.0001], [0.0158, 0.0007, 0.0006], [0, 0, 0.55]);
  p.rod('gun', [0, 0.06, 0.0025], [0, 0.084, 0.0025], 0.005, 0.003).turned('brass', [[0.0072, 0], [0.0078, 0.004], [0.007, 0.009]], [0, 0.08, 0.0025], [0, 1, 0]);
  p.turned('orange', [[0.007, 0], [0.0112, 0.012], [0.0106, 0.035], [0.0126, 0.062], [0.009, 0.076], [0, 0.078]], [0, 0.086, 0.0025], [0, 1, 0]);
  return p.done('file');
}

function grinder() {
  const p = S(), disc = S(), R = 0.046;
  disc.rod('abrasive', [-0.0014, 0, 0], [0.0014, 0, 0], R, R, 40).rod('cream', [0.0014, 0, 0], [0.0018, 0, 0], 0.024).rod('steel', [0.001, 0, 0], [0.0055, 0, 0], 0.0095, 0.0095, 6);
  // guard: a half shell on the far side of the work
  p.plate('dark', [...circle(R + 0.005, 24, 0, 0, 0.35, Math.PI - 0.5), ...circle(R + 0.001, 24, 0, 0, 0.35, Math.PI - 0.5).reverse()], 0.017, [-0.0075, 0, R], [Math.PI / 2, Math.PI / 2, 0]);
  p.rod('gun', [0.007, 0, R], [0.017, 0, R], 0.017, 0.021).block('gun', [0.028, 0.012, R], [0.032, 0.05, 0.038], 0.012);
  p.turned('orange', [[0.019, 0], [0.0225, 0.006], [0.0225, 0.045], [0.0185, 0.062], [0.0178, 0.13], [0.0205, 0.148], [0.014, 0.156], [0, 0.157]], [0.028, 0.036, R], [0, 1, 0]);
  p.turned('grip', [[0.0184, 0], [0.0195, 0.004], [0.0195, 0.062], [0.0184, 0.066]], [0.028, 0.1, R], [0, 1, 0]).block('red', [0.028, 0.076, R + 0.0225], [0.009, 0.016, 0.004], 0.0018);
  for (let i = 0; i < 4; i++) p.block('rubber', [0.0505, 0.06 + i * 0.006, R], [0.002, 0.003, 0.02], 0.0008);
  // the second handle sticks up from the gear head
  p.rod('steel', [0.028, 0.006, R + 0.017], [0.028, 0.006, R + 0.032], 0.004).turned('rubber', [[0.008, 0], [0.0145, 0.004], [0.0115, 0.022], [0.013, 0.06], [0.0095, 0.074], [0, 0.075]], [0.028, 0.006, R + 0.028]);
  const tool = p.done('grinder'), turning = disc.done('disc');
  turning.position.set(0, 0, R);
  tool.add(turning);
  tool.userData = { spin: turning, axis: 'x' };
  return tool;
}

function prybar() {
  const p = S();
  p.block('red', [0, 0.085, 0.034], [0.017, 0.15, 0.0075], 0.0025, [-0.06, 0, 0]);
  p.tube('red', [[0, 0.016, 0.03], [0, 0.004, 0.026], [0, -0.003, 0.014], [0, -0.0005, 0.005]], 0.0052, 12).block('steel', [0, 0.0005, 0.005], [0.019, 0.0032, 0.012], 0.0012);
  p.block('steel', [0, 0.165, 0.0385], [0.019, 0.024, 0.0045], 0.0015, [-0.2, 0, 0]);
  return p.done('prybar');
}

// ---- joining

function torch() {
  const p = S();
  p.rod('tungsten', [0, 0, 0], [0, 0, 0.01], 0.0004, 0.0012).turned('ceramic', [[0.0042, 0], [0.0058, 0.001], [0.0078, 0.02], [0.0078, 0.024]], [0, 0, 0.006]).turned('grip', [[0.0088, 0], [0.0095, 0.004], [0.0095, 0.018], [0.0066, 0.023]], [0, 0, 0.029]);
  p.rod('grip', [0, 0, 0.046], [0, -0.004, 0.083], 0.0056, 0.004).ball('grip', [0, -0.004, 0.083], 0.0042);
  p.tube('grip', [[0, 0, 0.038], [0, 0.016, 0.05], [0, 0.045, 0.078], [0, 0.082, 0.117]], 0.0086, 14);
  p.rod('red', [0, 0.075, 0.1095], [0, 0.082, 0.1175], 0.0098).rod('leather', [0, 0.082, 0.1175], [0, 0.094, 0.13], 0.0074);
  return p.done('torch');
}

function fillerrod() { const p = S(); p.rod('copper', [0, 0, 0], [0, 0, 0.3], 0.0014); p.rod('brushed', [0, 0, 0.294], [0, 0, 0.3], 0.0015); return p.done('fillerrod'); }

function glue() {
  const p = S();
  p.turned('orange', [[0.0011, 0], [0.0019, 0.008], [0.0062, 0.026], [0.0105, 0.029], [0.0108, 0.036], [0, 0.0362]], [0, 0, 0]);
  p.turned('white', [[0.0092, 0], [0.0155, 0.006], [0.0168, 0.012], [0.0168, 0.066], [0.0148, 0.072], [0, 0.073]], [0, 0, 0.034]).turned('blue', [[0.01705, 0], [0.01705, 0.034]], [0, 0, 0.052]);
  return p.done('glue');
}

function spraycan() {
  const p = S(), z = 0.0215;
  p.block('white', [0, 0.004, 0.0075], [0.011, 0.012, 0.0145], 0.004).rod('dark', [0, 0.004, 0.0002], [0, 0.004, 0.001], 0.0016);
  p.turned('white', [[0.004, 0], [0.0055, 0.004], [0.0165, 0.009], [0.0235, 0.015], [0.0245, 0.017]], [0, 0.006, z], [0, 1, 0]).turned('brushed', [[0.0245, 0], [0.0252, 0.0015], [0.0245, 0.003]], [0, 0.023, z], [0, 1, 0]);
  p.turned('white', [[0.02435, 0], [0.02435, 0.018]], [0, 0.06, z], [0, 1, 0]).turned('brushed', [[0.0242, 0], [0.0252, 0.0012], [0.024, 0.0035], [0.019, 0.004], [0, 0.002]], [0, 0.124, z], [0, 1, 0]);
  const tool = p.done('spraycan'), band = new Mesh(new CylinderGeometry(0.0242, 0.0242, 0.098, 32, 1, true), new MeshStandardMaterial({ color: '#d3332b', roughness: 0.32 }));
  band.position.set(0, 0.075, z);
  band.castShadow = band.receiveShadow = true;
  tool.add(band);
  tool.userData = { paint: (colour) => band.material.color.set(colour) };
  return tool;
}

// ---- measuring

function tape() {
  const p = S();
  p.block('yellow', [0, 0.021, 0.034], [0.03, 0.054, 0.062], 0.011).block('grip', [0, 0.03, 0.04], [0.0325, 0.03, 0.046], 0.009).rod('chrome', [0.0155, 0.021, 0.034], [0.0172, 0.021, 0.034], 0.0135).rod('chrome', [-0.0155, 0.021, 0.034], [-0.0172, 0.021, 0.034], 0.0135);
  p.block('grip', [0, -0.0035, 0.008], [0.026, 0.007, 0.014], 0.002);
  const blade = S();
  blade.box('yellow', [0, 0, -0.5], [0.0145, 0.0006, 1]);
  for (let i = 1; i < 40; i++) blade.box('rubber', [i % 5 ? -0.0045 : -0.002, 0.0004, -i / 40], [i % 5 ? 0.0055 : 0.0105, 0.0002, 0.0045]);
  const hook = S();
  hook.block('steel', [0, -0.0035, 0], [0.016, 0.011, 0.0012], 0.0005);
  const tool = p.done('tape'), strip = blade.done('blade'), end = hook.done('hook');
  tool.add(strip, end);
  strip.scale.z = 0.02; end.position.z = -0.02;
  tool.userData = { stretch: (d) => { strip.scale.z = Math.max(0.005, d / TOOLFIT); end.position.z = -d / TOOLFIT; } };
  return tool;
}

// the jaws measure along x: one at -d/2, the other at +d/2
function caliper() {
  const p = S(), slide = S(), side = [[0, 0], [0.0014, 0.0005], [0.011, 0.03], [0.011, 0.044], [0, 0.044]];
  p.plate('steel', side.map(([x, y]) => [-x, y]), 0.003, [0, 0.0015, 0], [Math.PI / 2, 0, 0]).block('steel', [0.062, 0, 0.0465], [0.155, 0.0032, 0.0125], 0.001);
  for (let i = 0; i < 24; i++) p.box('rubber', [0.012 + i * 0.005, -0.0017, 0.044 + (i % 5 ? 0 : 0.0015)], [0.0005, 0.0003, i % 5 ? 0.003 : 0.006]);
  slide.plate('steel', side, 0.003, [0, 0.0015, 0], [Math.PI / 2, 0, 0]).block('grip', [0.024, 0, 0.047], [0.05, 0.0105, 0.026], 0.003).block('lit', [0.02, -0.0053, 0.0485], [0.026, 0.0006, 0.0125], 0.0003);
  slide.rod('brushed', [0.047, 0.002, 0.0335], [0.047, 0.002, 0.0295], 0.0045).ball('red', [0.04, -0.0056, 0.049], 0.002);
  const tool = p.done('caliper'), moving = slide.done('slide');
  tool.add(moving);
  tool.userData = { open: (d) => { moving.position.x = d / TOOLFIT; } };
  return tool;
}

function multimeter() {
  const p = S();
  p.block('yellow', [0, 0, 0.018], [0.082, 0.15, 0.034], 0.009).block('grip', [0, 0, 0.02], [0.073, 0.141, 0.035], 0.007).block('glass', [0, 0.044, 0.0375], [0.06, 0.036, 0.001], 0.0004).block('lit', [0, 0.044, 0.0381], [0.053, 0.029, 0.0006], 0.0002);
  p.rod('rubber', [0, -0.012, 0.037], [0, -0.012, 0.044], 0.0195, 0.0175).block('white', [0, -0.002, 0.0445], [0.0025, 0.013, 0.001], 0.0004);
  for (let i = 0; i < 11; i++) p.ball(i % 4 ? 'white' : 'red', [0.0255 * Math.sin(i * 0.5 - 2.5), -0.012 + 0.0255 * Math.cos(i * 0.5 - 2.5), 0.0378], 0.0012);
  for (const [x, c] of [[-0.018, 'rubber'], [0.018, 'red']]) p.rod(c, [x, -0.057, 0.037], [x, -0.057, 0.05], 0.0062);
  return p.done('multimeter');
}
function probe(colour) {
  const p = S();
  p.rod('chrome', [0, 0, 0], [0, 0, 0.018], 0.0005, 0.0013).turned(colour, [[0.0032, 0], [0.0058, 0.003], [0.0082, 0.02], [0.0062, 0.026], [0.0062, 0.088], [0.0038, 0.096], [0, 0.0962]], [0, 0, 0.017]);
  p.ring(colour, [0, 0, 0.04], 0.0078, 0.0016);
  return p.done('probe');
}

function tweezers() {
  const p = S();
  for (const s of [-1, 1]) p.tube('steel', [[s * 0.0006, 0, 0], [s * 0.0028, 0, 0.02], [s * 0.0052, 0, 0.055], [s * 0.0036, 0, 0.09], [s * 0.0008, 0, 0.112]], 0.0021, 6);
  p.block('blue', [0.0052, 0, 0.055], [0.0022, 0.0084, 0.036], 0.001).block('blue', [-0.0052, 0, 0.055], [0.0022, 0.0084, 0.036], 0.001);
  return p.done('tweezers');
}

// ---- reading, writing, driving

// Pictures on screens and sheets are drawn once. Without a browser (tests) there are none
function picture(w, h, draw) {
  if (typeof document === 'undefined') return null;
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  draw(canvas.getContext('2d'), w, h);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
function screen(map, w, h, colour = '#ffffff') { const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial(map ? { map } : { color: colour })); return m; }

// a drawing of a robot from above, white on layout blue
function layout(g, w, h) {
  g.fillStyle = '#23297a'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(232,235,238,.16)'; g.lineWidth = 1;
  for (let x = 0; x < w; x += w / 24) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  for (let y = 0; y < h; y += w / 24) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  g.strokeStyle = '#e8ebee'; g.lineWidth = w / 170;
  const box = (x, y, a, b) => g.strokeRect(x * w, y * h, a * w, b * h), ring = (x, y, r) => { g.beginPath(); g.arc(x * w, y * h, r * w, 0, TAU); g.stroke(); };
  box(0.2, 0.24, 0.44, 0.42); box(0.14, 0.27, 0.05, 0.36); box(0.65, 0.27, 0.05, 0.36); ring(0.42, 0.45, 0.085); ring(0.42, 0.45, 0.02); box(0.26, 0.3, 0.09, 0.09); box(0.5, 0.3, 0.09, 0.09); box(0.28, 0.54, 0.29, 0.07);
  g.beginPath(); g.moveTo(0.2 * w, 0.75 * h); g.lineTo(0.64 * w, 0.75 * h); g.moveTo(0.8 * w, 0.24 * h); g.lineTo(0.8 * w, 0.66 * h); g.stroke();
  g.fillStyle = '#e8ebee';
  for (let i = 0; i < 5; i++) g.fillRect(0.72 * w, (0.76 + i * 0.035) * h, (0.1 + 0.12 * ((i * 7) % 5) / 5) * w, h * 0.012);
}
function program(g, w, h) {
  g.fillStyle = '#11172a'; g.fillRect(0, 0, w, h);
  const inks = ['#8fd3c4', '#e8ebee', '#f0b35a', '#9fb4ff', '#d98c8c'];
  for (let i = 0; i < 17; i++) for (let k = 0, x = 0.06 + [0, 1, 1, 2, 2, 1, 0][i % 7] * 0.05; k < 4 && x < 0.9; k++) { const l = 0.05 + ((i * 37 + k * 53) % 23) / 130; g.fillStyle = inks[(i * 3 + k) % 5]; g.fillRect(x * w, (0.06 + i * 0.053) * h, l * w, h * 0.022); x += l + 0.02; }
}

function sheet() {
  const group = S().block('layout', [0, 0, 0.0004], [0.3, 0.21, 0.0008], 0.0003).done('sheet'), front = screen(picture(1024, 716, layout), 0.296, 0.206, '#23297a');
  front.position.z = 0.0011;
  group.add(front);
  return group;
}
function tablet() {
  const group = S().block('black', [0, 0, 0.0045], [0.235, 0.165, 0.009], 0.004).block('glass', [0, 0, 0.0092], [0.225, 0.155, 0.0008], 0.0003).done('tablet'), front = screen(picture(1024, 700, layout), 0.212, 0.142, '#23297a');
  front.position.z = 0.0099;
  group.add(front);
  return group;
}
function laptop() {
  const p = S();
  p.block('brushed', [0, 0, 0.0065], [0.31, 0.21, 0.013], 0.005).block('grip', [0, 0.024, 0.0132], [0.275, 0.108, 0.001], 0.0004).block('gun', [0, -0.066, 0.0133], [0.1, 0.055, 0.0006], 0.0002);
  for (let r = 0; r < 5; r++) for (let c = 0; c < 13; c++) p.block('rubber', [-0.126 + c * 0.021, 0.066 - r * 0.021, 0.0142], [0.0175, 0.0175, 0.0022], 0.0008);
  p.frame([0, 0.105, 0.012], [-1.92, 0, 0]);          // the lid: it opens away from whoever types
  p.block('brushed', [0, -0.1, 0], [0.31, 0.205, 0.0065], 0.003).block('glass', [0, -0.1, 0.0033], [0.3, 0.194, 0.0006], 0.0002);
  const group = p.done('laptop'), front = screen(picture(900, 580, program), 0.288, 0.181, '#11172a');
  front.position.set(0, 0.105, 0.012); front.rotation.x = -1.92; front.translateY(-0.1); front.translateZ(0.0039); front.rotateZ(Math.PI);
  group.add(front);
  return group;
}

function radio() {
  const p = S();
  p.block('grip', [0, 0, 0.018], [0.165, 0.12, 0.034], 0.014).block('rubber', [-0.086, -0.012, 0.012], [0.03, 0.09, 0.036], 0.013).block('rubber', [0.086, -0.012, 0.012], [0.03, 0.09, 0.036], 0.013).block('red', [0, 0.01, 0.0352], [0.05, 0.088, 0.0018], 0.0006);
  p.block('glass', [0, -0.034, 0.0358], [0.056, 0.03, 0.0016], 0.0006).block('lit', [0, -0.034, 0.0368], [0.049, 0.023, 0.0004], 0.0001);
  p.rod('rubber', [0, 0.058, 0.018], [0, 0.07, 0.022], 0.007).rod('rubber', [0, 0.07, 0.022], [0, 0.165, 0.075], 0.0052, 0.0042);
  for (const x of [-0.05, 0.05]) p.rod('dark', [x, 0.008, 0.0345], [x, 0.008, 0.0372], 0.0195, 0.0182).rod('steel', [x * 1.2, 0.055, 0.034], [x * 1.22, 0.059, 0.049], 0.0024);
  const tool = p.done('radio'), sticks = [-1, 1].map((s) => {
    const one = S().rod('steel', [0, 0, 0], [0, 0, 0.016], 0.0021).turned('dark', [[0.0025, 0], [0.0062, 0.001], [0.0068, 0.004], [0, 0.0052]], [0, 0, 0.015]).ball('rubber', [0, 0, 0], 0.0085, [1, 1, 0.55]).done('stick');
    one.position.set(s * 0.05, 0.008, 0.0368);
    tool.add(one);
    return one;
  });
  tool.userData = { sticks };                        // left, right: tilt them with rotation.x and rotation.y
  return tool;
}

function crate() {
  const p = S(), W = 0.36, D = 0.25, H = 0.13, T = 0.007;
  for (const s of [-1, 1]) {
    for (const z of [0.024, 0.066, 0.108]) p.block('wood', [0, s * (D / 2 - T / 2), z], [W, T, 0.036], 0.002);
    for (const z of [0.024, 0.066]) p.block('wood', [s * (W / 2 - T / 2), 0, z], [T, D - 2 * T, 0.036], 0.002);
    for (const y of [-0.085, 0.085]) p.block('wood', [s * (W / 2 - T / 2), y, 0.108], [T, 0.066, 0.036], 0.002);
    p.rod('ash', [s * (W / 2 - T / 2), -0.056, 0.115], [s * (W / 2 - T / 2), 0.056, 0.115], 0.0088);
    for (const x of [-1, 1]) p.block('ash', [x * (W / 2 - 0.017), s * (D / 2 - 0.017), H / 2], [0.02, 0.02, H - 0.006], 0.002);
  }
  for (let i = 0; i < 5; i++) p.block('ash', [0, -0.094 + i * 0.047, 0.004], [W - 0.012, 0.043, 0.007], 0.002);
  return p.done('crate');
}

// ---- the box the tools of one worker live in: an open tote with a round handle. slots says where each one stands

const TOTE = { w: 0.42, d: 0.19, h: 0.085 };
const SLOTS = {
  driver: [-0.155, 0.045, 0.012], hammer: [-0.085, 0.05, 0.06], spanner: [-0.03, 0.055, 0.075], file: [0.02, 0.05, 0.07], prybar: [0.075, 0.05, 0.055], glue: [0.13, 0.055, 0.012], spraycan: [0.178, 0.05, 0.02],
  iron: [-0.17, -0.052, 0.014], solder: [-0.12, -0.055, 0.02], hexkey: [-0.082, -0.05, 0.07], longkey: [0.05, -0.05, 0.05], tweezers: [-0.045, -0.052, 0.014], caliper: [0.012, -0.05, 0.035], probered: [0.085, -0.055, 0.012], probeblack: [0.108, -0.055, 0.012], tape: [0.155, -0.052, 0.012],
};
// those whose handle lies along +Y stand on their heads in the box, handle up
const UPRIGHT = new Set(['hammer', 'spanner', 'file', 'prybar', 'spraycan', 'hexkey', 'longkey']);

export function tote(colour = 'red') {
  const p = S(), { w, d, h } = TOTE;
  p.block(colour, [0, 0, 0.004], [w, d, 0.008], 0.003);
  for (const s of [-1, 1]) {
    p.block(colour, [0, s * (d / 2 - 0.004), h / 2], [w, 0.008, h], 0.003);
    p.plate(colour, [[-d / 2, 0], [d / 2, 0], [d / 2, h], [0.026, 0.205], [-0.026, 0.205], [-d / 2, h]], 0.008, [s * (w / 2 - 0.004) - 0.004, 0, 0], [Math.PI / 2, Math.PI / 2, 0], 0.0008);
  }
  p.rod('ash', [-w / 2 + 0.004, 0, 0.186], [w / 2 - 0.004, 0, 0.186], 0.0105).block('grip', [0, 0, 0.05], [w - 0.016, 0.005, 0.06], 0.001);
  return p.done('tote');
}

// where a tool stands in its box: { at, up (+Z of the tool), side (+Y of the tool) } in metres of the box
export function slot(name) {
  const at = SLOTS[name];
  if (!at) return null;
  if (name === 'spraycan') return { at: [at[0], at[1], 0.15], z: [0, 1, 0], y: [0, 0, -1] };
  if (UPRIGHT.has(name)) return { at, z: [0, Math.sign(at[1]), 0], y: [0, 0, 1] };
  if (name === 'driver') return { at, z: [0, 0, 1], y: [0, 1, 0] };
  return { at, z: [0, 0, 1], y: [0, Math.sign(at[1]) || 1, 0] };
}

// ---- small things that are used up

// a screw, its head's underside at the origin, going along -Z. size: 3, 4, 5 … as in M4
export function screw(size = 4, length = 12) {
  const r = size / 2000, long = Math.max(0.006, length / 1000), p = S();
  p.rod('dark', [0, 0, 0], [0, 0, r * 2], r * 1.65, r * 1.62, 18).rod('black', [0, 0, r * 2.01], [0, 0, r * 1.0], r * 0.9, r * 0.9, 6).rod('steel', [0, 0, 0], [0, 0, -long], r * 0.94, r * 0.9, 12);
  for (let z = r * 0.7; z < long - r * 0.4; z += r * 0.5) p.ring('steel', [0, 0, -z], r * 0.88, r * 0.17, [0.1, 0, 0]);
  return p.done('screw');
}

export function tin() {
  const p = S(), q = [];
  p.turned('brushed', [[0, 0.0005], [0.034, 0.0005], [0.036, 0.003], [0.036, 0.017], [0.0372, 0.0185], [0.035, 0.0185], [0.0345, 0.004], [0, 0.003]], [0, 0, 0], [0, 0, 1], 36);
  for (let i = 0; i < 34; i++) { const a = i * 2.4, r = 0.029 * Math.sqrt((i + 0.5) / 34), z = 0.006 + 0.007 * (1 - r / 0.03) + (i % 3) * 0.0016; q.push([r * Math.cos(a), r * Math.sin(a), z, a * 1.7]); }
  for (const [x, y, z, a] of q) p.rod('steel', [x - 0.0045 * Math.cos(a), y - 0.0045 * Math.sin(a), z], [x + 0.0045 * Math.cos(a), y + 0.0045 * Math.sin(a), z + 0.0015], 0.0017, 0.0017, 8).rod('dark', [x + 0.0045 * Math.cos(a), y + 0.0045 * Math.sin(a), z + 0.0015], [x + 0.0085 * Math.cos(a), y + 0.0085 * Math.sin(a), z + 0.002], 0.0032, 0.0032, 10);
  return p.done('tin');
}

// a reel of wire. It turns about x
export function spool(colour = 'red') {
  const p = S();
  p.rod('grip', [-0.0125, 0, 0], [-0.0105, 0, 0], 0.021).rod('grip', [0.0105, 0, 0], [0.0125, 0, 0], 0.021).rod(colour, [-0.0105, 0, 0], [0.0105, 0, 0], 0.0168);
  for (let i = 0; i < 7; i++) p.ring(colour, [-0.0092 + i * 0.0031, 0, 0], 0.0166, 0.0016, [0, Math.PI / 2, 0]);
  p.rod('white', [0.0126, 0, 0], [0.0129, 0, 0], 0.0095);
  return p.done('spool');
}

export function plugModel(colour = 'yellow') {
  const p = S();
  p.block(colour, [0, 0, 0.0085], [0.016, 0.0082, 0.016], 0.002).rod('brass', [-0.0036, 0, 0.0008], [-0.0036, 0, -0.005], 0.0021).rod('brass', [0.0036, 0, 0.0008], [0.0036, 0, -0.005], 0.0021);
  p.tube('red', [[-0.0036, 0, 0.016], [-0.004, 0.001, 0.026], [-0.002, 0.006, 0.042]], 0.0021, 8).tube('rubber', [[0.0036, 0, 0.016], [0.0035, 0.001, 0.026], [0.003, 0.006, 0.042]], 0.0021, 8);
  return p.done('plug');
}

// ---- all of them: how to make it, how to hold it

const penAt = (z, y = 0, way = [0, 0, 1]) => ({ how: 'pen', at: [0, y, z], way });
const byEnds = (x, z) => ({
  hold: { how: 'edge', at: [x, -0.02, z], up: [-1, 0.1, 0], palm: [0, 0, 1] },
  second: { how: 'edge', at: [-x, -0.02, z], up: [1, 0.1, 0], palm: [0, 0, 1] },
});
export const TOOLS = {
  iron: { make: iron, hold: penAt(0.102), cord: [0, 0, 0.188], corded: 'rubber' },
  solder: { make: solderwire, hold: penAt(0.112, 0.003) },
  driver: { make: driver, hold: { how: 'pistol', at: [0, 0.062, 0.117], up: [0, 0.17, -1], th: [0, -1, -0.17], thick: 0.0155 } },
  hexkey: { make: hexkey, hold: { how: 'pinch', at: [0, 0.074, 0.027], up: [0, -0.75, -0.65], palm: [0, 0.3, -0.95] } },
  spanner: { make: spanner, hold: { how: 'bar', at: [0, 0.096, 0.003], rod: [0, -1, 0], thick: 0.006 } },
  hammer: { make: hammer, hold: { how: 'bar', at: [0, 0.162, 0.034], rod: [0, -1, 0], thick: 0.0095 } },
  longkey: { make: longkey, hold: { how: 'pinch', at: [0, 0.164, 0.027], up: [0, -0.75, -0.65], palm: [0, 0.3, -0.95] } },
  file: { make: file, hold: { how: 'bar', at: [0, 0.128, 0.0025], rod: [0, -1, 0], thick: 0.0115 }, second: { how: 'pinch', at: [0, -0.06, 0.004], up: [0, 0.35, -0.94], palm: [0, 0.94, 0.35] } },
  grinder: { make: grinder, hold: { how: 'bar', at: [0.028, 0.134, 0.046], rod: [0, -1, 0], thick: 0.0195 }, second: { how: 'bar', at: [0.028, 0.006, 0.11], rod: [0, 0, 1], thick: 0.013 }, cord: [0.028, 0.193, 0.046], corded: 'orange' },
  prybar: { make: prybar, hold: { how: 'bar', at: [0, 0.115, 0.036], rod: [0, -1, 0], thick: 0.008 } },
  torch: { make: torch, hold: penAt(0.07, 0.036, [0, 0.72, 0.69]), cord: [0, 0.094, 0.13], corded: 'black' },
  fillerrod: { make: fillerrod, hold: penAt(0.125) },
  glue: { make: glue, hold: { how: 'bar', at: [0, 0, 0.075], rod: [0, 0, 1], thick: 0.0168 } },
  spraycan: { make: spraycan, hold: { how: 'bar', at: [0, 0.066, 0.0215], rod: [0, -1, 0], thick: 0.0242, pose: 'spray' } },
  tape: { make: tape, hold: { how: 'bar', at: [0, 0.026, 0.038], rod: [0, 0.5, -0.87], thick: 0.022 } },
  caliper: { make: caliper, hold: { how: 'pinch', at: [0.047, 0, 0.036], up: [-0.35, 0, -0.94], palm: [-0.94, 0, 0.35] } },
  multimeter: { make: multimeter, hold: { how: 'flat', at: [0.041, -0.02, 0.018], up: [0, 1, 0], palm: [-1, 0, 0] } },
  probered: { make: () => probe('red'), hold: penAt(0.045), cord: [0, 0, 0.112], corded: 'red' },
  probeblack: { make: () => probe('rubber'), hold: penAt(0.045), cord: [0, 0, 0.112], corded: 'rubber' },
  tweezers: { make: tweezers, hold: penAt(0.05) },
  sheet: { make: sheet, hold: { how: 'edge', at: [0.146, -0.02, 0.0004], up: [-1, 0.1, 0], palm: [0, 0, 1] }, second: { how: 'edge', at: [-0.146, -0.02, 0.0004], up: [1, 0.1, 0], palm: [0, 0, 1] } },
  tablet: { make: tablet, hold: { how: 'edge', at: [0.114, -0.015, 0.0045], up: [-1, 0.1, 0], palm: [0, 0, 1] }, second: { how: 'edge', at: [-0.114, -0.015, 0.0045], up: [1, 0.1, 0], palm: [0, 0, 1] } },
  // held by both ends, or in the left hand alone while the right one writes on it (pages.js)
  drawing: { make: pages.drawing, ...byEnds(0.146, 0.0004) },
  slate: { make: pages.slate, ...byEnds(0.131, 0.003) },
  manual: { make: pages.manual, ...byEnds(0.112, 0.003) },
  notebook: { make: pages.notebook, ...byEnds(0.072, 0.003) },
  pad: { make: pages.pad, ...byEnds(0.131, 0.003) },
  pencil: { make: pages.pencil, hold: penAt(0.045) },
  laptop: { make: laptop, hold: { how: 'edge', at: [0.154, 0, 0.006], up: [-1, 0, 0], palm: [0, 0, 1] }, second: { how: 'edge', at: [-0.154, 0, 0.006], up: [1, 0, 0], palm: [0, 0, 1] } },
  radio: { make: radio, hold: { how: 'thumb', at: [0.088, -0.012, 0.012], up: [-0.25, 0.8, 0.0], palm: [-0.97, -0.2, 0.1] }, second: { how: 'thumb', at: [-0.088, -0.012, 0.012], up: [0.25, 0.8, 0], palm: [0.97, -0.2, 0.1] } },
  crate: { make: crate, hold: { how: 'bar', at: [0.1765, 0, 0.115], rod: [0, 1, 0], thick: 0.0088 }, second: { how: 'bar', at: [-0.1765, 0, 0.115], rod: [0, 1, 0], thick: 0.0088 } },
};
// Everything above is written down in the size of tools for people
const fitted = (hold) => ({ ...hold, at: hold.at.map((x) => x * TOOLFIT), ...(hold.thick ? { thick: hold.thick * TOOLFIT } : {}) });
for (const tool of Object.values(TOOLS)) {
  tool.hold = fitted(tool.hold);
  if (tool.second) tool.second = fitted(tool.second);
  if (tool.cord) tool.cord = tool.cord.map((x) => x * TOOLFIT);
}
export const KIT = Object.keys(SLOTS);
// the multimeter leans against the front of the box
export const multimeterSpot = { at: [0.09, -0.128, 0.008], turn: [1.12, 0, 0] };

export function makeTool(name) {
  const entry = TOOLS[name];
  if (!entry) throw new Error(`There is no tool called ${name}. There are ${Object.keys(TOOLS).join(', ')}.`);
  const group = new Group();
  group.name = `tool ${name}`;
  const model = entry.make();
  model.scale.setScalar(TOOLFIT);
  group.add(model);
  group.userData = model.userData;
  return group;
}
