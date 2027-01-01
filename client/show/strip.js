// FOR TRYING OUT ONLY. Film strips: eight pictures a second side by side, the mech above, below it whoever drives it, all at the same moment.
//   await lab.strips({ moves: ['jab', 'kick'], who: ['bean:1.3x0.8', 'puffer'], cell: [170, 210] })      the page then shows the strips instead of the hall
//   blind: true       only one pilot, no names, in a changed order (lab.key has it): can one tell what the mech is told to do?
//   film: [0, 8]      seconds of the fight itself, both pilots and both mechs
import { Vector3 } from 'three';
import { Pilot } from './pilot.js';
import { FLOOR, MARK } from './ring.js';
import { W } from './sparring.js';

const V = (x, y, z) => new Vector3(x, y, z), GO = (o) => (m) => [[0, () => { m.pace = o; }], [0.8, () => { m.pace = [0, 0, 0]; }]];
// what lasts how long. Steps have no word of their own in sparring.js: the frame of the mech moves
export const MOVES = {
  guard: [1.2, () => []], jab: [0.7, W.jab], cross: [0.9, W.cross], hook: [0.95, W.hook], 'right hook': [1.0, W.rightHook], uppercut: [1.0, W.uppercut], 'left uppercut': [1.0, (m) => W.uppercut(m, 'L')], block: [0.95, W.block],
  'slip left': [0.8, (m) => W.slip(m, 1)], 'slip right': [0.8, (m) => W.slip(m, -1)], duck: [0.8, W.duck], kick: [1.1, W.kick], 'hop in': [1.1, W.hopIn], clinch: [2.3, W.clinch],
  forward: [1.3, GO([1.2, 0, 0])], back: [1.3, GO([-1.2, 0, 0])], 'to the left': [1.3, GO([0, 1.2, 0])], 'to the right': [1.3, GO([0, -1.2, 0])], 'turn left': [1.3, GO([0, 0, 1.8])], 'turn right': [1.3, GO([0, 0, -1.8])],
  // what a pilot does by itself: to this mood, from that one. The camera goes near
  'headset down': [1.0, () => [], { mood: 'fight', was: 'stare' }], 'headset up': [1.0, () => [], { mood: 'break', was: 'fight' }], 'headset off': [1.6, () => [], { mood: 'lost', was: 'fight' }], won: [1.5, () => [], { mood: 'won', was: 'fight' }],
  falls: [1.4, () => [], { event: { e: 'down', dir: [-1, 0.2] } }], 'gets up': [1.4, () => [], { event: { e: 'up', seconds: 1.0 }, down: true }],
};

const paper = (w, h) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }); c.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;z-index:99999`; c.className = 'strip'; document.body.append(c); return c.getContext('2d'); };

export async function strips(lab, o) {
  const lamp = lab.ring.spots[0], was = lamp.position.clone(), aim = lamp.target.position.clone();             // one lamp goes along from pilot to pilot
  try { return await drawn(lab, o ?? {}); } finally { lamp.position.copy(was); lamp.target.position.copy(aim); lamp.target.updateMatrixWorld(); }
}

async function drawn(lab, { moves = Object.keys(MOVES), who = null, cell = [170, 210], fps = 8, blind = false, film = null, before = 0.125, views = null }) {
  const { picture, camera, renderer } = lab, [cw, ch] = cell; lab.held = lab.free = true;
  picture.resize(cw, ch, 2); camera.aspect = cw / ch; picture.aperture = 40; picture.air = 0;
  if (who) await cast(lab, who);
  const shot = (g, x, y, from, at, fov, far = 60) => {
    camera.position.copy(from); camera.up.set(0, 0, 1); camera.lookAt(at); camera.fov = fov; camera.near = 0.2; camera.far = far; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); picture.focus = from.distanceTo(at); picture.on = null; picture.fresh = true;
    lab.crew.posed(); for (let i = 0; i < 2; i++) lab.draw(); g.drawImage(renderer.domElement, x, y, cw, ch);
  };
  // from in front, on the side of the hall: the same for both, so that they can be compared
  const pilotAt = (g, x, y, p, near = false) => { const [c, s] = p.facing, m = p.mark, lamp = lab.ring.spots[0]; lamp.position.set(m.x, m.y - 0.28, 2.74); lamp.target.position.set(m.x, m.y, 0.6); lamp.target.updateMatrixWorld(); const far = near ? 0.62 : 1, high = p.high - 0.10; shot(g, x, y, V(m.x + (c * 1.75 + s * 1.5) * far, m.y + (s * 1.75 - c * 1.5) * far, m.z + high + 0.36 * far), V(m.x + c * 0.15, m.y + s * 0.15, m.z + high + (near ? 0.08 : 0)), 34, 2.9); };
  const mechAt = (g, x, y, k, on = null) => {
    const b = lab.spar[k ? 'b' : 'a'].doll.p.base, c = k ? -1 : 1, at = on ?? V(b.x, b.y, 0);
    lab.machines.forEach((m, i) => { m.group.visible = i === k; }); shot(g, x, y, V(at.x + c * 2.0, at.y - c * 1.72, FLOOR + 1.15), V(at.x + c * 0.12, at.y, FLOOR + 0.62), 33); lab.machines.forEach((m) => { m.group.visible = true; });
  };
  const n = (s) => Math.round(s * fps), step = (s) => { for (let i = 0; i < Math.round(s * 60); i++) lab.step(1 / 60); };
  const pilots = lab.pilots.filter((_, i) => i !== 1), names = lab.names.filter((_, i) => i !== 1), left = blind ? 34 : 86;

  if (film) {
    const [t0, t1] = film, cols = views?.cols ?? n(2), all = n(t1 - t0), g = paper(left + cols * cw, Math.ceil(all / cols) * (4 * ch + 26)); g.fillStyle = '#17191a'; g.fillRect(0, 0, 9999, 99999); g.font = '14px sans-serif';
    while (lab.clock < t0 - 1e-6) lab.step(1 / 60);
    for (let i = 0; i < all; i++) {
      const goal = t0 + i / fps; while (lab.clock < goal - 1e-6) lab.step(1 / 120);
      const x = left + (i % cols) * cw, y = Math.floor(i / cols) * (4 * ch + 26); g.fillStyle = '#e8d8b8'; g.fillText(`${goal.toFixed(2)} s`, x + 4, y + 17); if (i % cols === 0) ['mech a', lab.names[0], lab.names[1], 'mech b'].forEach((t, r) => t.split('.').forEach((u, k) => g.fillText(u, 6, y + 50 + r * ch + k * 16)));
      mechAt(g, x, y + 22, 0); pilotAt(g, x, y + 22 + ch, lab.pilots[0]); pilotAt(g, x, y + 22 + 2 * ch, lab.pilots[1]); mechAt(g, x, y + 22 + 3 * ch, 1);
      await new Promise((r) => setTimeout(r, 0));
    }
    return lab.spar.log;
  }

  const list = blind ? [...moves].map((m) => [Math.random(), m]).sort((a, b) => a[0] - b[0]).map((m) => m[1]) : moves, rows = blind ? 1 : 1 + pilots.length, most = Math.max(...list.map((m) => n(MOVES[m][0]) + 2)), high = rows * ch + 24;
  if (blind) globalThis.lab.key = list;
  const g = paper(left + most * cw, list.length * high); g.fillStyle = '#17191a'; g.fillRect(0, 0, 9999, 99999); g.font = '14px sans-serif';
  const { a, b } = lab.spar; lab.spar.queue.length = 0;
  for (const p of lab.pilots) p.mood('fight');
  step(1.4);
  for (const [k, name] of list.entries()) {
    a.relax(0.2); a.goal = b.goal = null; a.pace = [0, 0, 0]; b.pace = [0, 0, 0]; a.v = [0, 0]; a.w = 0; Object.assign(a.base, { x: -0.52, y: 0, yaw: 0 }); Object.assign(b.base, { x: 0.52, y: 0, yaw: Math.PI }); for (const s of ['L', 'R']) a.plant[s].at = a.hall([s === 'L' ? 0.15 : -0.19, s === 'L' ? 0.135 : -0.135]);
    for (const p of lab.pilots) { p.wasAt = null; p.mechYaw = null; p.lost = {}; p.mood(MOVES[name][2]?.was ?? 'fight'); if (MOVES[name][2]?.down) p.event({ e: 'down', dir: [-1, 0.2] }); }
    step(1.3); const on = V(a.base.x, a.base.y, 0), [long, words, o = {}] = MOVES[name], y = k * high, t0 = lab.spar.t + before; lab.spar.does(t0, a, words(a)); if (o.mood) lab.spar.at(t0, () => lab.pilots.forEach((p) => p.mood(o.mood))); if (o.event) lab.spar.at(t0, () => lab.pilots.forEach((p) => p.event(o.event))); lab.spar.queue.sort((p, q) => p[0] - q[0]);
    g.fillStyle = '#e8d8b8'; g.fillText(blind ? String(k + 1) : name, 6, y + 17); if (!blind) ['mech', ...names].forEach((t, r) => t.split('.').forEach((u, i) => g.fillText(u, 6, y + 50 + r * ch + i * 16)));
    for (let i = 0; i < n(long) + 2; i++) {
      const x = left + i * cw; if (!blind) g.fillText(`${Math.round((lab.spar.t - t0) * 1000)} ms`, x + 4, y + 17);
      if (!blind) mechAt(g, x, y + 22, 0, on);
      pilots.forEach((p, r) => { if (!blind || r === 0) pilotAt(g, x, y + 22 + (blind ? 0 : (r + 1) * ch), p, Boolean(o.mood)); });
      for (let j = 0; j < 120 / fps; j++) lab.step(1 / 120);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  return blind ? 'order kept in lab.key' : list;
}

// more of them on the same mech, each at a mark of its own behind the first
async function cast(lab, names) {
  for (const [i, name] of names.entries()) {
    const at = [-MARK - 3.2 * (i + 1), 0], w = lab.crew.add({ name, look: lab.lookOf(name), home: [...at, 1.1], face: [0, 0, 1.1] });
    const p = new Pilot(w, { mech: lab.spar.facts, mark: [...at, 0.02], yaw: 0, clear: 0.71, colour: ['#3f7f8c', '#d8a03a', '#7a5aa0'][i % 3] }); lab.pilots.push(p); lab.names.push(name); await p.ready;
  }
}
