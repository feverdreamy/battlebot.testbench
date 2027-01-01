// Looks at a bench picture by picture, in Node: does anything jump, and does anything appear that nobody has brought?
//   const watch = new Watch(bench); after every step: watch.look(); at the end: watch.jumps, watch.sudden → [{ t, what, far, act }]
import { Vector3 } from 'three';

const LEAST = 0.03, JAB = 0.05;           // m that a thing, and a hand, may go from one picture to the next in any case: a driver is put on a screw quickly
const TIMES = 4;                          // so many times further than in the picture before and the one after: that is no movement
const SLIDE = 0.003;                      // m from one picture to the next: that is moving. A disc that swings to rest on its axle does less
const NEAR = 0.10;                        // m: as far as a hand goes in one picture
const HERE = { x: 0.95, y: 0.52 };        // the top of the bench: what is out of it comes and goes out of sight

export class Watch {
  constructor(bench, fps = 30) { Object.assign(this, { bench, fps, n: 0, was: new Map(), names: new WeakMap(), count: 0, jumps: [], sudden: [], alone: [] }); }

  look() {
    this.n++;
    const now = this.places();
    for (const [key, p] of now) {
      // went: how far it is from where it was. far: the same, but another piece in its place has not moved, nor has a part that the agent has just put elsewhere
      const old = this.was.get(key), went = old && !old.drawn && !p.drawn && old.node === p.node ? p.at.distanceTo(old.at) : 0, far = old?.of === p.of ? went : 0;
      Object.assign(p, { far, went });
      if (old && old.far > (p.doing ? JAB : LEAST) && old.far > TIMES * Math.max(old.before, went)) this.note(this.jumps, old.doing ? `${key} (${old.doing})` : key, old.far, -1);
      p.before = old?.went ?? 0;
      this.slides(key, p, went);
      if (!old && p.thing && this.n > 1 && this.onBench(p.at) && !this.stood(p)) this.note(this.sudden, `${key} at ${p.at.toArray().map((x) => x.toFixed(2))}, ${p.how}`, 0, 0);
    }
    for (const [key, old] of this.was) if (old.name && !now.has(key) && this.onBench(old.at) && this.left(key)) this.note(this.sudden, `${key} is gone from ${old.at.toArray().map((x) => x.toFixed(2))}, ${old.how}`, 0, 0);
    this.was = now;
  }

  // Is it still on the bench, for the stage, although one does not see it any more?
  left(key) {
    const thing = this.bench.stage.shown.get?.(key), rec = thing && this.bench.seen?.recs.get(thing);
    return Boolean(rec?.piece) && ['tray', 'crate', 'jig', 'robot', 'hands'].includes(thing.at);
  }

  // It is on the robot or on its tray, nobody has it in the hands, and it goes from one place to another by itself: that is how a belt came
  // back to its tray and slid from there to its pulleys. slow: a tray that is pushed aside, and what stands on a jig that is carried
  slides(key, p, went) {
    if (!p.name || went < SLIDE || !['robot', 'tray', 'crate'].includes(p.how) || !this.onBench(p.at) || !p.rest) { p.slid = 0; return; }
    p.slid = (this.was.get(key)?.slid ?? 0) + 1;
    if (p.slid === 3) this.note(this.alone, `${key} slides by itself, ${p.how}`, went, 0);
  }

  // Was it there already, under another name? What is raw metal in one picture is a part of the robot in the next
  stood({ at, node }) {
    for (const p of this.was.values()) if (p.thing && (p.node === node || p.at.distanceTo(at) < NEAR)) return true;
    return false;
  }

  note(list, what, far, ago) {
    const you = this.bench.stage.pace.you;
    list.push({ t: +((this.n + ago) / this.fps).toFixed(2), what, far: +far.toFixed(3), act: `${you.job?.do}/${you.act?.act}` });
  }

  // in one line, for whoever reads it
  get told() {
    const list = (all) => all.slice(0, 40).map((x) => `${x.t} s ${x.what} ${x.far} m, ${x.act}`).join('; ');
    return `jumps ${this.jumps.length}: ${list(this.jumps)} | sudden ${this.sudden.length}: ${list(this.sudden)} | by itself ${this.alone.length}: ${list(this.alone)}`;
  }

  nameOf(carrier) {
    if (!this.names.has(carrier)) this.names.set(carrier, `${carrier.kind} ${++this.count}`);
    return this.names.get(carrier);
  }

  onBench({ x, y }) { return Math.abs(x) < HERE.x && Math.abs(y) < HERE.y; }

  // Everything that is to be seen now: the robot, every part, every tray, the hands and the head
  places() {
    const { seen, standing, lying, crew, group } = this.bench, out = new Map();
    const tops = new Set([group, crew?.group]), hands = this.bench.inHands?.() ?? new Set(), held = (node) => { for (let n = node; n; n = n.parent) if (hands.has(n)) return true; return false; };
    group.updateWorldMatrix(true, false);
    const add = (key, node, thing, how, of) => {
      if (!node || !shown(node, tops)) return;
      node.updateWorldMatrix(true, false);
      out.set(key, { at: new Vector3().setFromMatrixPosition(node.matrixWorld), thing, node, how, of });
    };
    add('the robot', standing.root, false);
    for (const [thing, rec] of seen.recs) {
      if (rec.piece && rec.drawn) out.set(thing.key, { at: new Vector3(), thing: true, node: rec.node, how: thing.at, of: rec.of, drawn: true });          // a belt: the hands draw it themselves while they pull it over
      else if (rec.piece) add(thing.key, rec.node, true, thing.at, rec.of);
      const p = out.get(thing.key);
      if (p && !p.drawn) Object.assign(p, { name: true, rest: !standing.busy && !held(rec.node) });
    }
    for (const c of lying.carriers) {
      add(this.nameOf(c), c.holder, false, '', `${c.w} ${c.d}`);                 // one that has grown has its middle somewhere else
      for (const rec of c.slots.keys()) add(`${this.nameOf(c)}, ${rec.node?.uuid}`, rec.node, true);      // what is on its way has no other name yet
    }
    for (const w of crew?.workers ?? []) {
      if (w.figure.group.visible) out.set(`head of ${w.name}`, { at: w.figure.pos.clone() });
      for (const hand of w.lanes[0].pair.hands) if (hand.on && hand.mesh.visible) out.set(`hand ${w.name} ${hand.side}`, { at: hand.p.clone(), doing: `${w.queue[0]?.kind ?? 'nothing'}, ${hand.key}` });
    }
    return out;
  }
}

// Is it to be seen, as far as this bench has a say in it? Above the bench house.js hides whole rooms between two pictures
function shown(node, tops) {
  let n = node;
  for (; n.parent && !tops.has(n); n = n.parent) if (!n.visible) return false;
  return n !== node && (tops.has(n) || n.visible);
}
