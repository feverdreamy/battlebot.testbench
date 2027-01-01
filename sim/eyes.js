// Cameras on board, and the small computer behind each that says what is in the picture.
//
// A camera draws the shapes everything collides by (item.hulls, which follow every cut) into a small buffer of distances and
// parts, from where its lens really is and the way it points. What stands in front hides what is behind, its own weapon too.
// The parts of its own machine that never move against the lens are drawn by their true shape instead: a hull fills the hole that
// was drilled for the lens. It looks through clear plates (polycarbonate and acrylic without paint).
// What it reports is counted from that buffer and nothing else. It never knows names, damage or batteries, and it doesn't know
// what it can't see: why the other one is not in the picture stands on the tape for the people watching, not in the reading.
//
//   eyes = new Eyes({ machine, power, box, machines, all, seed })       machines: the two that fight. all: with blocks that lie about
//   eyes.any             false: there is no camera, nothing is spent
//   eyes.tick(t)         60 times a second: takes the pictures that are due, hands over what has arrived
//   eyes.read(id)        → { ok, why, at, age, fresh, blind, things: [{ what, n, bearing, height, wide, tall, m, err, open, spins, sure }] }
//   eyes.all()           → the same of every camera, by id
//   eyes.hit(record)     a blow anywhere (the record of the event `hit`): cracks, dirt, a flash
//   eyes.why(id)         words for the people watching: why it doesn't see the other machine, or ''
//   eyes.told()          → a line for each camera for its builder, after a test: how often it had the other one in the picture, and why not
//   eyes.forTape(id)     → rows since it was last asked: [frame, frame of the picture, why, [[kind, n, x0, y0, x1, y1, cm, sure], …]]
//   eyes.about()         → for the head of the tape: where each camera sits and how much it sees

import { add, clamp, cross, dot, length, makeRandom, matMul, matVec, mul, normalize, quatFromAxis, quatToMat, sub } from './world.js';
import * as geometry from '../core/geometry.js';
import { isClear } from '../core/lens.js';
import { frontOf } from './machine.js';
import { Picture } from './picture.js';

export const KINDS = ['robot', 'rotor', 'piece'];
const DEG = Math.PI / 180;
const FRAME = 60;                  // frames of the tape a second
const LEAST = 0.15;                // surer than this, or it isn't told
const MOST = 8;                    // things in one look
const FORGETS = 0.5;               // s out of sight, and it gets a new number
const OPEN_FOR = 0.008;            // s of light a picture takes: turning blurs it
const CRACKS = 3, DIRT = 50, FLASH = 200;                  // J: a blow on the lens, one close to it, one in front of it
const NEAR_LENS = 0.15, DAZZLES = 1;                       // m
const TILT = 0.3;                  // deg the picture stands beside the level, slowly wandering
const TURNS = 30;                  // rad/s from which a rotor looks like one
const BEHIND = 0.0005;             // m the glass lies behind its rim: what touches the rim is still in front of it
const NOTHING = { at: [], near: [] };

export class Eyes {
  constructor({ machine, power, box, machines, all = machines, seed }) {
    Object.assign(this, { machine, power, box, machines, everything: all });
    this.random = makeRandom(seed * 4099 + machine.side * 65537 + 7);
    this.cameras = (power?.sensors ?? []).filter((s) => /camera/.test(s.type)).map((entry) => this.camera(entry)).filter(Boolean);
    this.any = this.cameras.length > 0;
    this.time = 0;
  }

  camera(entry) {
    const def = this.machine.robot.items[entry.item], item = this.machine.byIndex.get(entry.item);
    if (!item) return null;
    const { fov = 70, px = [160, 120], fps = 20, late = 0.09, lens = [0, 0, 0] } = def.spec;
    const { r, t } = def.place, col = (k) => [r[0][k], r[1][k], r[2][k]];
    const dir = normalize(col(0)), up = normalize(col(2));
    return {
      entry, def, item, id: def.id, fov, fps, late, dir, up, at: mul(add(matVec(r.flat(), lens), t), 0.001),
      picture: new Picture(px[0], px[1], fov), aside: 2 * Math.PI * this.random(), lean: 0, next: this.random() / fps, seen: new Map(), last: 0,
      sheet: new Picture(px[0], px[1], fov), mount: null, smear: 0, cracked: false, white: false, waiting: [], now: null, fresh: false, rows: [], looks: 0, found: 0, missed: new Map(),
    };
  }

  about() {
    return this.cameras.map(({ id, item, def, fov, picture: { w, h }, fps, at, dir, up }) => ({
      id, item: def.index, fov, w, h, fps, link: item.link.index, at: at.map(tidy), dir: dir.map(tidy), up: up.map(tidy),
    }));
  }

  // --- 60 times a second ------------------------------------------------------------------------

  tick(t) {
    this.time = t;
    for (const c of this.cameras) {
      c.fresh = false;
      c.trouble = this.power.sensorTrouble(c.entry);
      if (c.trouble) { this.goDark(c); continue; }
      c.dark = null;
      if (t >= c.next - 1e-6) {
        c.next = Math.max(c.next + 1 / c.fps, t);
        c.waiting.push({ ...this.look(c), at: t });
      }
      while (c.waiting.length && c.waiting[0].at + c.late <= t + 1e-6) {
        c.now = c.waiting.shift();
        c.fresh = true;
        c.rows.push([frameOf(t), frameOf(c.now.at), c.now.why, c.now.boxes]);
      }
    }
  }

  goDark(c) {
    if (c.dark !== c.trouble) c.rows.push([frameOf(this.time), frameOf(this.time), c.trouble, []]);
    c.dark = c.trouble;
    c.waiting.length = 0;
    c.now = null;
  }

  read(id) {
    const c = this.cameras.find((x) => x.id === id);
    if (!c) return null;
    if (c.trouble) return { ok: false, why: c.trouble };
    if (!c.now) return { ok: true, at: null, age: null, fresh: false, blind: null, things: [] };
    return { ok: true, at: c.now.at, age: this.time - c.now.at, fresh: c.fresh, blind: c.now.blind, things: c.now.things };
  }

  all() {
    const out = {};
    for (const c of this.cameras) out[c.id] = this.read(c.id);
    return out;
  }

  why(id) {
    const c = this.cameras.find((x) => x.id === id);
    return c ? c.trouble ?? c.now?.why ?? '' : '';
  }

  told() {
    const share = (n, c) => `${Math.round(100 * n / c.looks)} %`;
    return this.cameras.filter((c) => c.looks || c.dark).map((c) => {
      const [why, n] = [...c.missed].sort((a, b) => b[1] - a[1])[0] ?? [];
      const saw = c.looks ? `the other one was in ${share(c.found, c)} of its pictures${n > 0.1 * c.looks ? `; in ${share(n, c)} not, because ${/^(its|the|it|half|a) /.test(why) ? why : `it was ${why}`}` : ''}` : 'no picture';
      return `${c.id}: ${saw}.${c.dark ? ` At the end it was dark: ${c.dark}.` : ''}`;
    });
  }

  forTape(id) {
    const c = this.cameras.find((x) => x.id === id);
    return c ? c.rows.splice(0) : [];
  }

  // --- one picture --------------------------------------------------------------------------------

  /** Where the lens is and how the picture lies: { eye, rot (picture → world: right, down, ahead), ang }. */
  pose(c) {
    const { body } = c.item, spin = this.machine.spinOf(c.item, body);
    const turn = spin ? quatToMat(quatFromAxis(spin.axis, spin.angle)) : null;
    const at = turn ? add(spin.at, matVec(turn, sub(c.at, spin.at))) : c.at;
    const { base } = this.mountOf(c);
    return {
      eye: body.toWorld(at), rot: matMul(body.rot, turn ? matMul(turn, base) : base),
      ang: spin ? add(body.ang, mul(spin.worldAxis, spin.rate)) : body.ang,
    };
  }

  /** How it sits on its machine: { base (picture → the frame of its body), drawn (own part → what it covers of the picture) }. */
  mountOf(c) {
    // One that has worked loose lets it sag to one side, always the same one, half a degree at a time. Nobody tells the program.
    const tired = Math.max(0, ...[...c.item.joints].map((j) => j.tired ?? 0)), sag = tired > 0.3 ? Math.round(10 * tired) / 2 : 0;
    if (c.mount?.sag === sag) return c.mount;
    const right = cross(c.dir, c.up);
    const dir = normalize(add(c.dir, mul(add(mul(right, Math.cos(c.aside)), mul(c.up, Math.sin(c.aside))), sag * DEG)));
    const x = normalize(cross(dir, c.up)), y = cross(dir, x);
    c.sheet.begin({ eye: sub(c.at, mul(dir, BEHIND)), rot: [x[0], y[0], dir[0], x[1], y[1], dir[1], x[2], y[2], dir[2]] });
    return c.mount = { sag, base: c.sheet.rot, drawn: new Map() };
  }

  /** The own parts that never move against the lens, with every hole they have. Each is drawn again when it was cut or bent. */
  drawOwn(c, items) {
    const { drawn } = this.mountOf(c);
    for (const item of items) {
      if (!item.hulls.length || item.def.sticker) continue;
      let known = drawn.get(item);
      if (known?.solid !== item.solid) drawn.set(item, known = { solid: item.solid, ...(isClear(item.def) || !c.sheet.reaches(item) ? NOTHING : c.sheet.outline(geometry.meshOf(item.solid))) });
      c.picture.lay(item, known);
    }
  }

  look(c) {
    const { picture } = c, pose = this.pose(c), foe = this.machines.find((m) => m !== this.machine) ?? null;
    const drift = Math.exp(-(this.time - c.last) / 0.4);
    c.last = this.time;
    c.lean = c.lean * drift + TILT * this.normal() * Math.sqrt(1 - drift * drift);
    picture.begin(pose);
    if (foe) picture.draw(foe, foe.items.filter((i) => !i.off));
    picture.keepWhole();                                                       // what could be seen of it if nothing stood in front
    if (foe) picture.draw(foe, foe.items.filter((i) => i.off));
    const { body } = c.item, turns = this.machine.spinOf(c.item, body);
    const still = (i) => i !== c.item && i.solid && i.body === body && this.machine.spinOf(i, body) === turns;
    for (const m of this.everything) if (m !== foe) picture.draw(m, m === this.machine ? m.items.filter((i) => !still(i) && !(isClear(i.def) && !i.off)) : m.items, c.item);
    this.drawOwn(c, this.machine.items.filter(still));
    if (c.cracked) picture.halve(Math.sin(c.aside) > 0);

    // Turning along the picture smears it: by how many pixels, and with that how sure one can be.
    const across = Math.hypot(dot(pose.ang, column(pose.rot, 0)), dot(pose.ang, column(pose.rot, 1))) / DEG;
    const blur = across * OPEN_FOR / (c.fov / picture.w), sharp = (1 - Math.min(0.8, c.smear)) / (1 + blur / 4);
    const white = c.white;
    c.white = false;
    const groups = white ? [] : picture.groups((item) => this.kindOf(item, foe));
    const found = groups.map((g) => this.thing(c, pose, g, sharp)).filter((x) => x.thing.sure >= LEAST);
    found.sort((a, b) => KINDS.indexOf(a.thing.what) - KINDS.indexOf(b.thing.what) || b.thing.sure - a.thing.sure).splice(MOST);
    const things = found.map(({ g, thing }) => ({ ...thing, n: this.number(c, g.key) }));
    const seesIt = things.some((x) => x.what === 'robot'), why = seesIt || !foe ? '' : white ? 'a flash in front of it' : this.whyNot(c, pose, foe, sharp);
    if (foe) { c.looks++; if (seesIt) c.found++; else c.missed.set(why, (c.missed.get(why) ?? 0) + 1); }
    return {
      things, blind: white ? 'white' : sharp < 0.4 ? (c.smear > 0.5 ? 'dirty' : 'blurred') : null,
      boxes: found.map(({ g }, k) => boxOf(g, things[k], picture)),
      why,
    };
  }

  /** To which thing in the picture a pixel of this item belongs: [key, kind], or null for what nobody looks for. */
  kindOf(item, foe) {
    if (item.off || item.body.loose) return [`piece ${item.body.name}`, 'piece'];
    if (item.machine === foe) return ['robot', 'robot', ...(item.link.spin && !item.link.def.wheel ? [`rotor ${item.link.id}`, 'rotor'] : [])];
    return item.machine.prop ? [`piece ${item.machine.side}`, 'piece'] : null;
  }

  thing(c, pose, g, sharp) {
    const { picture } = c, { w, h, f } = picture;
    const v = (g.y0 + g.y1) / 2 - h / 2, { m, err } = this.distance(c, pose, g);
    // Half way between the directions of its two edges: of something near, the middle of the picture would be another
    const [left, right] = [g.x0, g.x1].map((x) => { const way = matVec(pose.rot, [(x - w / 2) / f, v / f, 1]); return Math.atan2(way[1], way[0]) / DEG; });
    const middle = left + wrap(right - left) / 2 - this.machine.heading() / DEG;
    const me = { up: this.machine.up(), front: this.machine.robot.design?.driver?.front };
    const open = g.what === 'piece' ? 1 : Math.min(1, g.px / Math.max(1, g.whole));
    return { g, thing: {
      what: g.what, n: 0,
      bearing: round(wrap(middle - frontOf(me)), 1), height: round(-Math.atan(v / f) / DEG, 1),
      wide: round((Math.atan((g.x1 - w / 2) / f) - Math.atan((g.x0 - w / 2) / f)) / DEG, 1), tall: round((Math.atan((g.y1 - h / 2) / f) - Math.atan((g.y0 - h / 2) / f)) / DEG, 1),
      m: round(m, 2), err: round(err, 2), open: round(open, 2), ...(g.what === 'rotor' && { spins: Math.abs(g.link.spin?.rate ?? 0) > TURNS }),
      sure: round(clamp((g.px - 4) / 40, 0, 1) * Math.sqrt(open) * sharp, 2),
    } };
  }

  /**
   * How far it is, in two ways, and the surer of the two. From where it stands on the floor: how far below the level that is,
   * and the lens knows how high it sits. And from how large it looks, for one who has seen robots before.
   */
  distance(c, pose, g) {
    const { w, h, f } = c.picture;
    const size = { err: 0.15 + g.m / Math.max(1, g.x1 - g.x0) };
    size.m = Math.max(0.05, g.m + 0.6 * size.err * this.normal());
    if (g.what === 'rotor' || !g.stands || g.y1 >= h) return size;
    const foot = matVec(pose.rot, [(g.x0 + g.x1 - w) / 2 / f, (g.y1 - h / 2) / f, 1]), high = pose.eye[2];
    const down = Math.atan2(-foot[2], Math.hypot(foot[0], foot[1])) + c.lean * DEG;
    if (down < 0.5 * DEG || high < 0.02) return size;
    const m = high / Math.tan(down), err = m * m / high * (1 / f + 0.5 * DEG);
    return err < size.err ? { m, err } : size;
  }

  number(c, key) {
    const t = this.time, known = c.seen.get(key);
    const n = known && t - known.t < FORGETS ? known.n : c.counted = (c.counted ?? 0) + 1;
    c.seen.set(key, { n, t });
    return n;
  }

  whyNot(c, pose, foe, sharp) {
    const { picture } = c, { total, hidden, by } = picture.behind(foe);
    if (total > 12 && hidden > 0.5 * total) return by.machine === this.machine ? `its own ${nameOf(by)} is in the way` : `behind ${nameOf(by)}`;
    if (total) return sharp < 0.4 ? 'it turns too fast to see' : c.cracked ? 'half of the picture is gone' : 'too far away';
    const d = sub(foe.frame.com, pose.eye), z = dot(d, column(pose.rot, 2));
    return z > 0 && length(d) > 0 && Math.abs(dot(d, column(pose.rot, 1))) > z * picture.h / 2 / picture.f ? 'it looks above or below the other one' : 'the other one is not in front of it';
  }

  // --- what blows do to it ------------------------------------------------------------------------

  hit({ item, on, J, at }) {
    if (!at || !(J > CRACKS)) return;
    for (const c of this.cameras) {
      if (c.trouble) continue;
      if (on === this.machine.side && item === c.id) c.cracked = true;
      if (J < DIRT) continue;
      const pose = this.pose(c), d = sub(at, pose.eye), far = length(d);
      if (far < NEAR_LENS) c.smear += 0.05;
      if (J > FLASH && far < DAZZLES && dot(d, column(pose.rot, 2)) > far * Math.cos(c.fov / 2 * DEG)) c.white = true;
    }
  }

  normal() { return (this.random() + this.random() + this.random() + this.random() - 2) * Math.sqrt(3); }
}

const frameOf = (t) => Math.round(t * FRAME);
const column = (m, k) => [m[k], m[3 + k], m[6 + k]];
const round = (x, digits) => Number(x.toFixed(digits));
const tidy = (x) => round(x, 5);
const wrap = (deg) => ((deg + 180) % 360 + 360) % 360 - 180;
const nameOf = (item) => (item.link && item.link.index > 0 ? item.link.id : item.id).replace(/_/g, ' ');

function boxOf(g, { n, m, sure }, { w, h }) {
  const x = (v) => Math.round(v / w * 999), y = (v) => Math.round(v / h * 999);
  return [KINDS.indexOf(g.what), n, x(g.x0), y(g.y0), x(g.x1), y(g.y1), Math.round(m * 100), Math.round(sure * 99)];
}
