// Two robots that stand facing each other on one floor, at one scale: for the match, the start of a fight, the result and the rematch.
//
//   machineOf(app, id)                    the drawing of a robot, wherever it is kept
//   whole(machine)                        the robot as it really is, with wires and all, as a metal the drawing can wear: { metal: whole(m) }
//   dress(machine, { real, later, lost, only })    how its lines look: gone under the metal, dashed where a part is still missing, red where one was lost
//   stand(app, [{ name, machine, node, ... }], ms) puts them into their places: the same millimetres for both, and one floor. clear: rectangles of
//                                         words that none of its parts may stand over
import { made, suit } from '../system/metal.js';
import { h } from '../system/pieces.js';

// The drawing of a robot that is kept. An improved robot keeps its id: then the old drawing goes
export async function machineOf(app, id) {
  const key = `robot/${id}`, bot = app.state.robots.find((b) => b.id === id), rev = `${bot?.rev}/${bot?.made}`, old = app.machines[key];
  if (old && old.rev !== rev && ![...Object.values(app.figs)].some((f) => f.machine === old && f.alpha > 0)) { old.dispose(); delete app.machines[key]; }
  const m = await app.machine(key);
  m.rev ??= rev;
  return m;
}
// A large machine takes a while: the empty places say so. → call it when the drawings are there
export function coming(...nodes) {
  const said = nodes.map(() => h('p', { className: 'note' }, 'The drawing is on its way.')), done = new Set(), t = setTimeout(() => nodes.forEach((n, k) => !done.has(n) && n.isConnected && !n.childNodes.length && n.append(said[k])), 1200);
  return (node) => {
    if (node) { done.add(node); said[nodes.indexOf(node)]?.remove(); }
    else { clearTimeout(t); for (const n of said) n.remove(); }
  };
}
// Who is here with this robot, and what came of a fight for one of the two sides
export const makerOf = (app, id) => app.here().find((a) => a.robotId === id) ?? null;
export function cameOf(f, id) {
  const me = f.a === id ? 0 : 1, foe = f.names[1 - me], won = f.winner === me, drew = f.winner === null || f.winner === undefined, void_ = f.how === 'no contest';
  return { foe, won, drew, text: `${void_ ? 'No contest with' : drew ? 'Drew with' : won ? 'Beat' : 'Lost to'} ${foe}`, how: void_ ? 'the game itself broke' : f.how === 'knockout' ? 'knockout' : drew ? 'a draw' : 'on points' };
}

const full = (model) => ({ bolts: [], wires: [], loops: [], welds: [], pins: [], drives: [], ...model });

// What its builder has dressed it in, as in the box: horns, flames, lettering. Here it stands still, so what hangs has fallen into place
function clothe(built, looks) {
  if (!looks?.length || !suit()) return;
  built.group.updateMatrixWorld(true);
  const worn = built.worn = suit().dress(built, looks, { scene: built.group });       // disposed with the finished machine
  for (let k = 0; k < 40; k++) worn.update(1 / 30, { ray: () => 0.25 });
  worn.calm();
}

const WHOLE = ['whole'];
export function whole(machine) {
  if (!machine.metals.has('whole')) {
    const built = made().buildModel(full(machine.model), { quality: 'high' });
    built.settle();
    clothe(built, machine.model.looks);
    const g = new machine.group.constructor();
    g.matrixAutoUpdate = false;
    built.group.scale.setScalar(1000);                                // built in metres, and the drawing counts in millimetres
    built.group.traverse((o) => { o.castShadow = o.receiveShadow = false; });
    g.add(built.group);
    g.userData.built = built;
    machine.metals.set('whole', g);
  }
  return WHOLE;
}

export function dress(machine, { real = false, later = [], lost = {}, only = null } = {}) {
  const d = machine.drawing, waits = new Set(later);
  d.ids.forEach((id, k) => {
    const g = d.goal[k], wire = id.startsWith('wire/'), gone = lost[id];
    Object.assign(g, { alpha: wire ? 0.9 : 1, weight: wire ? 0.9 : 1, fill: 0.075, red: 0, dash: 0, size: 1, away: [0, 0, 0] });
    if (waits.has(id)) Object.assign(g, { dash: 1, alpha: wire ? 0 : 0.85, fill: 0, weight: 0.8 });
    if (gone) Object.assign(g, gone === 'off' ? { red: 1, dash: 1, weight: 1.35, fill: 0.34 } : { red: 1, fill: 0.3 });
    if (gone && wire) g.alpha = 0;
    if (real) g.alpha = 0;
    if (only && !only.includes(id)) g.alpha = 0;
    d.items[k].glass = d.items[k].see || waits.has(id);
  });
  // what was lost inside is seen through whatever lies over it
  d.ids.forEach((id, n) => {
    if (lost[id] !== 'off' || id.startsWith('wire/')) return;
    const b = d.boxes[n], z = (b.min.z + b.max.z) / 2, x = d.middles[n];
    d.ids.forEach((other, k) => { const o = d.boxes[k]; if (other !== id && !other.startsWith('wire/') && o.min.z >= z && o.min.x < x.x && o.max.x > x.x && o.min.y < x.y && o.max.y > x.y) d.items[k].glass = true; });
  });
  d.restless = true;
}

// A picture of the robot whole and still, whatever is being done with its drawing on the page meanwhile: work() must make it at once
export function rested(machine, work) {
  const d = machine.drawing, copy = (list) => list.map((n) => ({ ...n, away: [...n.away] })), was = { now: copy(d.now), goal: copy(d.goal), glass: d.items.map((i) => i.glass) };
  dress(machine);
  d.settle();
  const made = work();
  d.now.forEach((n, k) => Object.assign(n, was.now[k]));
  d.goal.forEach((n, k) => Object.assign(n, was.goal[k]));
  d.items.forEach((i, k) => { i.glass = was.glass[k]; });
  d.write();
  d.restless = true;
  return made;
}

// list: [{ name, machine, node, az, el, share }]    node: the place it may fill; the smaller of the two is drawn smaller
export function stand(app, list, ms = 0) {
  const views = list.map((s) => ({ az: s.az, el: s.el ?? 13, flat: 0.55 }));
  const boxes = list.map((s) => s.node.getBoundingClientRect());
  const fits = list.map((s, k) => app.paper.fit(s.machine, views[k], boxes[k].width, boxes[k].height));
  const at = (k, size) => ({ size, x: boxes[k].left + boxes[k].width / 2 + (fits[k].dx * size) / fits[k].size, y: boxes[k].bottom + (fits[k].dy - fits[k].h / 2) * (size / fits[k].size) });
  // A tall boom can pass through the weight even at 80%. Move it inwards
  // within its own space first. If necessary reduce both at the same scale.
  const most = Math.min(...fits.map((f) => f.size)) * (list[0].share ?? 1);
  const clear = (s, k, size) => {
    const goal = at(k, size), r = boxes[k];
    if (!s.clear?.length) return goal;
    const right = r.left + r.width / 2 < app.W / 2;
    const room = Math.max(0, (r.width - fits[k].w * size / fits[k].size) / 2 - 6);
    let shift = 0;
    for (const id of s.machine.drawing.ids) {
      const b = app.paper.boundsOf({ machine: s.machine, ...views[k], ...goal }, [id], false);
      for (const c of s.clear) {
        if (b.y0 >= c.bottom + 4 || b.y1 <= c.top) continue;
        if (right && b.x1 + room > c.left - 8) shift = Math.max(shift, c.right + 8 - b.x0);
        if (!right && b.x0 - room < c.right + 8) shift = Math.max(shift, b.x1 - c.left + 8);
        if (shift > room) return null;
      }
    }
    goal.x += right ? shift : -shift;
    return goal;
  };
  let size = most, goals;
  for (let i = 0; i <= 20; i++) {
    size = most * (1 - i * 0.04);
    goals = list.map((s, k) => clear(s, k, size));
    if (goals.every(Boolean)) break;
  }
  return list.map((s, k) => {
    const f = app.put(s.name, s.machine, s.node, { ...views[k], pen: [1.1, 2.5].map((w) => w * Math.max(1, app.L.u)) }, ms), r = boxes[k];
    const goal = goals[k] ?? at(k, size);
    if (ms && !s.clear?.length && f.alpha > 0.05) app.glide.to(f, goal, ms); else { app.glide.stop(f, 'x', 'y', 'size'); Object.assign(f, goal); }
    f.metal = s.metal ?? null;
    return { ...goal, w: (fits[k].w * size) / fits[k].size, h: (fits[k].h * size) / fits[k].size, floor: r.bottom, mid: goal.x };
  });
}
