// What a blow does to the machine it lands on, and to the machine that gave it.
//
// Energy cuts, dents and breaks parts. Impulse divided by contact time is a force, and that force
// travels from the item that was struck through its joints to all the mass behind them: whatever
// can't carry its share lets go, and what is no longer connected falls off with its wires.
//
// Blows are only noted while velocities are being worked out; settle() deals with them between
// two steps, because that is when bodies may be split.

import * as geometry from '../core/geometry.js';
import { cutHulls, hullsWithin } from './shapes.js';
import {
  GROUP, STEP, groups, add, sub, mul, addScaled, dot, cross, length, distance, clamp, normalize,
  reject, matVec, matTVec, quatFromAxis, quatMul, quatToMat, perpendicular,
} from './world.js';
import { HARDNESS_PA, FLEX_MS, togetherMass, edgeOf } from './contact.js';
import * as Edge from '../core/edge.js';
import { islandsOf, nearestItem } from './machine.js';
import { Net } from './loads.js';
import { inTheWay, crushOf } from '../core/fastening.js';
import { Hurt } from './hurt.js';
import { angleFrom, costPerMm3, layersIn } from './sheet.js';
import { giveWay, boltsLeft } from './bolts.js';
import { coverOf, nearestOn } from './shield.js';
import { chance, growCrack, kicOf } from './chips.js';
import { scaleOf } from './scale.js';
import { tearTyre } from './rims.js';
import { deeper } from './press.js';
import { seenBy, printOf } from './imprint.js';

const G = 9.81;
const CATCHES = 8;                // m/s from which a passing tooth takes a loop of wire along

// Of the energy that goes into cutting, a chip carries most away; about a quarter bends and tears
// the metal around the cut.
const TORN = 0.25;

// Energy that cuts nothing (a skid, a slam) is mostly soaked up by the whole structure as bending
// that springs back and as noise. About a third stays in the item that was struck.
const STAYS = 0.33;

// Stress goes with the root of energy, and metals yield at 0.6 to 0.9 of what breaks them only after
// stretching a lot: the springy part is a few percent of the energy it takes to break something.
const ELASTIC = 0.04;

// A blow is taken in by the stuff within 3 cm of it: a crack or a plastic hinge needs no more. The rest of a big part
// only passes the force on, so it is no help however heavy it is.
const NEAR = 30;               // mm
const MOST_SPOTS = 24;         // per part, then the nearest one counts

// Lumps for a machine of 13.6 kg; for a bigger one they are bigger (cut in scale.js).
const SMALLEST_CUT = 60;       // mm³. Below this, scratches are saved up until they are worth a cut
const CHIP = 150;              // mm³. Nothing can hang on a lump smaller than this
const LEAST = 40;              // mm³. With less than this left of it a thing is gone
const MOST_GOUGES = 60;        // per item, then the shape is left alone and only energy counts
const MOST_LOOSE = 36;         // loose bodies in the box at once

// Sine of the angle between path and surface from which more of a glancing blow goes into the thump than into sliding.
const SQUARE = 0.37;

const THROWS = 60;               // J, for 13.6 kg. A blow of this much sends a machine where it did not mean to go

const SPLINTERS = 0.15;           // of what broke a place flies on with the pieces, more of it from brittle stuff

const CRACKED_WHEEL = 0.6;        // of its grip is left (judged, not measured)
const KEEPS = 0.02;               // of the work an edge takes itself, as long as it is up to what it cuts: it only wears
const TELLS = 0.2;                // mm rounder than when it was last told of, and it is told again
const COMB = 0.006;               // m around the tip of a passing tooth in which it catches a wire
// The numbers of the lighter of two machines (or of the one that ran into the box)
const between = (...machines) => scaleOf(Math.min(...machines.filter((m) => m && !m.prop).map((m) => m.robot.mass)));
const lumpOf = ({ machine }) => (!machine || machine.prop ? 1 : scaleOf(machine.robot.mass).cut);
const SHARP = { angle: 30, radius: 0 };
const HOW_IT_WENT = { crushed: 'was crushed flat', rolled: 'rolled over', chipped: 'chipped', worn: 'is worn' };
const mmOf = (x) => (x < 0.095 ? x.toFixed(2) : x.toFixed(1));

/** What it takes to part a wire or a hose: N with something behind it, m/s when it hangs free. */
function parts(edge, w) {
  if (!w) return { N: 0, v: 0 };
  if (!w.hose) {
    const mm2 = Edge.areaOf(w.wire.awg);
    return { N: Edge.wireForce(edge, mm2), v: Edge.wireSpeed(edge, mm2) };
  }
  const od = w.wire.od > 0 ? w.wire.od : 7, N = Edge.slice(edge, HOSE).push * Math.PI / 2 * od, mm2 = 0.6 * od * od;
  return { N, v: N / (2 * Math.sqrt(HOSE.uts * mm2 * mm2 * 1.2e-3)) };
}
const HOSE = { tear: 25, flow: 25, uts: 10 };                     // rubber with a layer of cord in it

const WHY = { bolts: 'bolts', weld: 'weld', glue: 'glue', print: 'glue', strap: 'glue', rubber: 'glue' };

const kN = (n) => (n >= 9950 ? `${Math.round(n / 1000)} kN` : n >= 95 ? `${(n / 1000).toFixed(1)} kN` : `${Math.round(n)} N`);

// ---------------------------------------------------------------------------------------------

export class Damage {
  /**
   * hooks: { power(side) → Power or null, emit(event), note(side, incident), hit(record), random() }
   */
  constructor(box, machines, hooks) {
    this.box = box;
    this.machines = machines;
    this.hooks = hooks;
    this.queue = [];
    this.count = 0;            // loose bodies so far, for their names
    this.loose = [];
    this.fires = [];
    this.freshMeshes = new Map();
    this.lastEvent = new Map();
    this.pierced = new Map();
    this.nextTidy = 0;
    this.nextMesh = 0;
    this.maxStress = { share: 0 };
    this.hurt = new Hurt(this);
  }

  // By the time a blow is dealt with everything has moved on by a step (7 cm for something thrown
  // at 35 m/s), so what it hit, and where on it, is written down at once.
  blow(record) {
    const { target, path, machine, link, zone, p } = record;
    const item = target.owner.machine ? this.itemOf(path.main, p) : null;
    const tooth = this.toothOf(machine, link, zone, p);
    this.queue.push({
      kind: 'blow', ...record, item, tooth,
      onItem: item && this.frameOf(item), onTooth: tooth && this.frameOf(tooth),
      mine: poseOf(link.body), other: item && poseOf(item.body),
    });
  }

  knock(record) { this.queue.push({ kind: 'knock', ...record }); }

  /** Deals with everything that happened in the last step. */
  settle() {
    const list = this.queue;
    this.queue = [];
    for (const r of list) {
      if (r.kind === 'blow') this.settleBlow(r);
      else this.settleKnock(r);
    }
    this.releaseBroken();
    this.hurt.push(STEP);
    const now = this.box.time;
    if (now >= this.nextTidy) {
      this.hurt.tick(0.05);
      this.burn(0.05);
      this.tidy();
      this.nextTidy = now + 0.05;
    }
    if (now >= this.nextMesh) this.sendMeshes();
  }

  power(machine) { return machine && !machine.prop ? this.hooks.power(machine.side) : null; }

  emit(event) { this.hooks.emit({ t: round(this.box.time, 4), ...event }); }

  // -------------------------------------------------------------------------------------------
  // Blows from teeth

  settleBlow(r) {
    const { machine, link, zone, target, path, theirs, tooth } = r;
    const foe = target.owner.machine ?? null;
    if (foe && r.item && !r.item.off) this.lookAhead(r, foe);
    const { item } = r;
    if (tooth?.off && !link.loose) return;
    const force = mul(r.j, 1000 / r.ms);
    // A tooth that doesn't dig in slides off a slope, but one that meets a face square bangs into it.
    const how = !foe ? wallOrFloor(path.main) : r.grab > 0.5 ? 'bite' : r.sinA > SQUARE ? 'slam' : 'skid';
    const sparks = r.speed > 8 && !!(zone.material.sparks || theirs.sparks);

    this.report(r, { foe, item, tooth, how, sparks, force });
    if (foe && r.energy > THROWS * scaleOf(foe.robot.mass).J) foe.thrown = this.box.time;
    // A frame that bends looks after its joints itself (form.js): r.bends.one the one that was struck, .two the one that struck.
    r.bends = this.forming?.strike(r) ?? {};
    this.wear(zone, r.cutJ * (1 - r.share) * (r.gives ? 1 : KEEPS) + r.ownJ, machine, link, r.frame.sense, { how: r.gives, p: r.p, on: theirs, item: tooth, over: r.over });
    const rest = Math.max(0, r.energy - r.cutJ);
    if (tooth && !tooth.off) {
      this.absorb(tooth, (TORN * r.cutJ + STAYS * rest) * (1 - r.share), 'its own blows', machine.side, r, tipAt(link, zone, r.onTooth.point(r.p)));
    }
    if (item && !item.off) this.hurtTarget(r, foe, force, rest);
    // The striker gets the same force back, through the tooth, the disc and the axle.
    if (tooth && !tooth.off) {
      this.hurt.because({ by: null, tool: 'its own blow', J: r.energy, own: true });
      this.chip(r, tooth, length(force));
      const back = mul(force, -1);
      this.loadAxle(machine, link, r.mine.dir(back), r.mine.point(r.p), r.ms, r.dOwn, r.energy);
      if (!r.bends.two) this.stress(machine, tooth, r.onTooth.dir(back), r.onTooth.point(r.p), r.ms, { by: null, own: true, J: r.energy, with: item?.id ?? how }, r.onTooth.turned);
    }
    this.hurt.because(null);
  }

  /**
   * What the tooth meets, in the order in which it meets it. A machine is one body to the engine, and what fills most
   * of the tooth's way there may be the battery under a lid that is still whole. Whatever comes first is struck.
   */
  lookAhead(r, foe) {
    const { zone, frame, path, item } = r;
    if (!item.solid) return;
    const { body } = item, spin = foe.spinOf(item, body);
    if (r.cutJ * r.share < 3) {
      // A tooth that skids over a lid has not been at what lies under it, however far the engine let it in.
      if (!spin) r.item = coverOf(foe, body, r.other.point(frame.c), r.other.point(r.p), { spare: item }) ?? item;
      return;
    }
    const list = [...body.items].filter((i) => i.solid && !i.def.sticker && !i.shredded && foe.spinOf(i, body) === spin);
    const tool = sectorTool(zone, frame, r.onItem, {
      from: path.entry - 0.08, to: path.exit + 0.08, outer: zone.r, inner: Math.max(zone.r - path.depth - 0.001, zone.root * 0.9),
    });
    if (!tool) return;
    const start = angleFrom(mul(r.onItem.point(frame.c), 1000), r.onItem.dir(frame.e1), r.onItem.dir(frame.e2), path.entry);
    r.layers = layersIn(list, { tool, start });
    tool.delete();
    if (r.layers.length) r.item = r.layers[0].item;
  }

  hurtTarget(r, foe, force, rest) {
    const { machine, item, tooth, target } = r;
    this.hurt.because({ by: machine.side, tool: tooth?.id ?? r.link.id, J: r.energy, at: r.p, through: [] });
    const dentJ = STAYS * rest * r.share;
    this.carve(r, foe, this.forming?.dent(foe, item, r, dentJ) ? 0 : dentJ);          // a dent takes nothing away (form.js)
    const soaked = (TORN * r.cutJ + STAYS * rest) * r.share;
    this.absorb(item, soaked, 'a blow', machine.side, r, r.onItem.point(r.p));
    if (item.def.kind === 'wheel' && r.grab > 0.4) tearTyre(this, foe, item, length(force), r.p);
    this.cutWires(r, foe, item);
    const cause = { by: machine.side, J: r.energy, with: tooth?.id, speed: r.speed };
    if (!r.bends.one) this.stress(foe, item, r.onItem.dir(force), r.onItem.point(r.p), r.ms, cause, r.onItem.turned);
    const link = target.owner.spin?.link ?? (item.body.link?.joint ? item.body.link : null);
    if (link) this.loadAxle(foe, link, r.other.dir(force), r.other.point(r.p), r.ms, target.owner.spin ? r.dTheirs : 0, r.energy);
  }

  itemOf(owner, p) {
    if (owner.item) return owner.item;
    return owner.spin ? owner.machine.itemOnSpin(owner.spin, p) : owner.link ? this.itemOnRotor(owner, p) : null;
  }

  itemOnRotor(owner, p) {
    const q = owner.body.toLocal(p);
    return nearestItem(owner.link.items.filter((i) => i.body === owner.body), q);
  }

  toothOf(machine, link, zone, p) {
    if (zone.item && !zone.item.off && link.items.length === 1) return zone.item;
    return link.spin ? machine.itemOnSpin(link.spin, p) : this.itemOnRotor({ body: link.body, link }, p);
  }

  report(r, { foe, item, tooth, how, sparks, force }) {
    const { machine } = r;
    const ns = length(r.j);
    const record = {
      e: 'hit', by: foe && foe !== machine ? machine.side : null, on: foe ? foe.side : machine.side,
      item: (foe ? item?.id : tooth?.id) ?? null, with: foe ? tooth?.id ?? null : null,
      at: tidy(r.p), dir: tidy(normalize(r.dir)), J: round(r.energy, 1), Ns: round(ns, 2), how, sparks,
      r: round(edgeOf(r.zone, r.frame.sense).radius, 2), w: Math.round(1000 * Math.min(r.path.width ?? Infinity, r.zone.to - r.zone.from)),          // how round its corner is by now, how wide its bite, mm
    };
    this.hooks.hit({ ...record, t: this.box.time, force: length(force), foe, machine, cutJ: r.cutJ, speed: r.speed, tooth: true, edge: r.edge, chip: r.chip });
    // Grinding strikes hundreds of times a second: show the big ones, and a sample of the rest.
    const key = `${machine.side}:${r.link.id}:${foe?.side ?? how}`;
    const last = this.lastEvent.get(key) ?? { t: -1, J: 0 };
    const quiet = this.box.time - last.t;
    if (r.energy < 2 * between(machine, foe).N && quiet < 0.25) return;
    if (quiet < 0.05 && r.energy < 2 * last.J) return;
    this.lastEvent.set(key, { t: this.box.time, J: r.energy });
    this.emit(record);
  }

  /**
   * What an edge takes up itself moves metal at its corner (core/edge.js blunted): it gets rounder, dents less and skids
   * sooner. Whenever the flat has grown by a millimetre it is ground on the tooth itself, for everybody to see.
   */
  wear(zone, joules, machine, link, sense, { how = null, p = null, on = null, item = zone.item, over = 0 } = {}) {
    if (!(joules > 0)) return;
    const edge = edgeOf(zone, sense), stuff = zone.material, wide = Math.max(edge.keel ? over : 1000 * (zone.to - zone.from), 1), L = scaleOf(machine.robot.mass).L;
    const was = edge.radius;
    edge.radius = Math.max(was, Math.min(Edge.blunted(edge, stuff, joules / zone.teeth, wide), 450 * zone.toothH));
    zone.wear += joules / stuff.cut;
    this.tellEdge(edge, was, { machine, item, how: how ?? 'worn', p, on });
    const flat = Edge.nose(edge);
    // Once it is a hammer its flat hardly grows any more, but it gets shorter: a quarter of a millimetre at a time
    const mm3 = (zone.wear - (zone.ground ?? 0)) / zone.teeth, blunt = flat > 2 * L;
    if (flat < (zone.flat ??= Edge.nose({ ...edge, radius: was })) + Math.max(1, L) && !(blunt && mm3 > 0.25 * L * flat * wide)) return;
    zone.flat = flat;
    zone.ground = zone.wear;
    for (const { back, front } of [...zone.phases]) this.grind(machine, link, zone, sense > 0 ? front : back, sense, mm3);
  }

  /** The same for a corner that was pushed into something (press.js, pierce). e: from imprint.js sharpAt, x: mm it went in. */
  wearPoint(item, e, on, J, x, p, how = null) {
    if (!e.of || !(J > 0)) return;
    const stuff = item.material, share = 1 - stuff.hardness / (stuff.hardness + on.hardness);
    how ??= Edge.verdict(e, stuff, on.hardness, x);
    const known = (item.blunt ??= new Map()).get(e.of) ?? { ...e.of };
    const was = known.radius, wide = e.of.length ? Math.min(e.of.length, 20) : 2 * (e.radius + x);
    known.radius = Math.max(was, Math.min(Edge.blunted(known, stuff, J * share * (how === 'holds' ? KEEPS : 1), wide), was + 0.5 * x + 0.1));
    item.blunt.set(e.of, known);
    this.tellEdge(known, was, { machine: item.machine, item, how: how === 'holds' ? 'worn' : how, p, on });
    if (how === 'chipped') this.flake(item, mul(this.frameOf(item).point(p), 1000), clamp(x, 0.5, 6), item.machine.side, p);
  }

  /** Once it is a fifth of a millimetre rounder than what was last said of it. */
  tellEdge(edge, was, { machine, item, how, p, on }) {
    edge.told ??= was;
    edge.made ??= was;
    if (edge.radius < edge.told + TELLS || !item) return;
    const say = `the edge of ${item.id} ${HOW_IT_WENT[how]}${on?.name ? ` on ${on.name}` : ''}: ${mmOf(edge.told)} mm round before, ${mmOf(edge.radius)} now`;
    edge.told = edge.radius;
    const at = p ?? item.body.toWorld(item.com);
    this.emit({ e: 'edge', side: machine.side, item: item.id, how, radius: round(edge.radius, 2), at: tidy(at), say });
    this.hooks.note(machine.side, { what: 'edge', item: item.id, how, was: edge.made, radius: edge.radius, on: on?.name ?? null, say });
  }

  /** Takes this much off the leading edge of a tooth, at 45 degrees. edge: where it stands on the rotor. */
  grind(machine, link, zone, edge, sense, mm3) {
    const out = add(mul(zone.e1, Math.cos(edge)), mul(zone.e2, Math.sin(edge)));
    const ahead = mul(cross(link.axis, out), sense);
    const corner = add(addScaled(link.at, link.axis, (zone.from + zone.to) / 2), mul(out, zone.r));
    const item = nearestItem(link.items.filter((i) => !i.off && i.solid && i.def.kind === 'part'), corner);
    if (!item) return;
    const away = normalize(add(out, ahead));
    const { Manifold } = geometry.wasm();
    const block = Manifold.cube([1000 * (zone.to - zone.from) + 2, 60, 60], true);
    const x = link.axis, y = cross(away, x);
    const beyond = (s) => block.transform([...x, 0, ...y, 0, ...away, 0, ...addScaled(mul(corner, 1000), away, 30 + s), 1]);
    // The drawing says only roughly where the edge is: go in until as much is off as was worn away.
    let deep = -30, high = 20;
    for (let k = 0; k < 12; k++) {
      const mid = (deep + high) / 2, tool = beyond(mid), chip = tool.intersect(item.solid);
      if (chip.volume() > mm3) deep = mid; else high = mid;
      tool.delete();
      chip.delete();
    }
    this.subtract(machine, item, beyond(high), { by: machine.side, p: link.body.toWorld(corner) });
    block.delete();
  }

  /** A tooth that was pressed too hard at its corner loses a flake there (chips.js). N: what it was pressed with. */
  chip(r, tooth, N) {
    const { machine, link, zone, path } = r;
    if (!tooth.solid || tooth.def.kind !== 'part' || !zone.phases.length) return;
    const edge = edgeOf(zone, r.frame.sense), wide = edge.keel ? Math.max(r.over, 1) : 1000 * clamp(path.width ?? Infinity, 0.001, zone.to - zone.from);
    const land = Math.max(r.sunk ?? 0, Edge.nose(edge));
    const share = chance({ N, wide, kic: kicOf(zone.material.id, zone.material), land, angle: edge.angle });
    const mm = growCrack(zone, share, this.hooks.random);
    if (!mm) return;
    const at = cornerAt(link, zone, r.onTooth.point(r.p), r.frame.sense, wide * (this.hooks.random() - 0.5) / 1000);
    const lost = this.flake(tooth, mul(at, 1000), mm, machine.side, r.p);
    if (!(lost > 1)) return;
    // Where it broke the corner is gone: over that much of its width it is as blunt as the flake is deep.
    edge.radius += Math.min(1, 2 * mm / wide) / zone.teeth * 0.3 * mm;
    const say = `${tooth.id} chipped: ${Math.round(N / 1000)} kN on ${Math.round(wide)} mm of its edge broke a ${mm.toFixed(1)} mm flake off`;
    this.emit({ e: 'chip', side: machine.side, item: tooth.id, at: tidy(r.p), mm3: Math.round(lost), say });
    this.hooks.note(machine.side, { what: 'chip', item: tooth.id, mm, say });
  }

  /** Breaks a flake of so many mm out of an item. q: mm in its frame. → mm³ */
  flake(item, q, mm, by, p) {
    const raw = geometry.wasm().Manifold.sphere(mm, 9);
    const lost = this.subtract(item.machine, item, raw.translate(q), { by, p });
    raw.delete();
    return lost;
  }

  loseMass(item, mm3) {
    const lost = Math.min(mm3 * (item.material.density ?? 5) * 1e-6, 0.02 * item.mass);
    const k = 1 - lost / item.mass;
    item.mass *= k;
    item.inertia = item.inertia.map((x) => x * k);
  }

  // -------------------------------------------------------------------------------------------
  // Cutting

  /**
   * From the world to the item's own (design) frame, as things are at this moment: undoes the pose
   * of its body and the turn of its rotor.
   */
  frameOf(item) {
    const pose = poseOf(item.body);
    const spin = item.machine.spinOf(item, item.body);
    if (!spin) return pose;
    const back = quatToMat(quatFromAxis(spin.axis, -spin.angle));
    return {
      turned: spin.angle,
      dir: (d) => matVec(back, pose.dir(d)),
      point: (p) => add(spin.at, matVec(back, sub(pose.point(p), spin.at))),
    };
  }

  /**
   * Spends the energy of a cut on what stands in the tooth's way, one thing after the other: the lid first, and what is
   * under it with what the lid has left. dentJ: what presses the outermost one in without cutting it.
   */
  carve(r, foe, dentJ) {
    const { path, zone, machine } = r;
    const layers = r.layers?.length ? r.layers : [{ item: r.item, mm3: path.volume * r.fresh * 1e9 }];
    const wide = 1000 * (zone.to - zone.from);
    let left = r.cutJ * r.share, went = 0, all = 0;
    for (const [k, layer] of layers.entries()) {
      const { item, mm3, at } = layer;
      all += mm3;
      if (left <= 0 || item.shredded) continue;
      // Bites thinner than its corner is round take no chip off, they only rub.
      if (!Edge.soft(item.material) && r.chip < Edge.leastChip(r.edge)) break;
      const cost = Math.max(costPerMm3(item, item.material, { mm3, wide, cut: Edge.costOf(r.edge, item.material, r.chip) }), 0.001);
      const took = Math.min(left / cost, mm3);
      // Metal that is dented has gone somewhere. What is soft springs back, and loses only what has been torn out of it.
      const dent = k || Edge.soft(item.material) ? 0 : dentJ * 1e9 / (HARDNESS_PA * item.material.hardness);
      this.gouge(r, foe, item, took + dent, layer);
      if (item.def.kind !== 'part' && !item.off) this.absorb(item, took * cost, 'a blow', machine.side, r, at ? mul(at, 0.001) : r.onItem.point(r.p));
      left -= took * cost;
      went += took;
      if (took < 0.9 * mm3) left = 0;
      else this.hurt.cause.through?.push(item.id);
    }
    r.reach = clamp(went / Math.max(all, 1), 0.15, 1);
  }

  /** Takes away what the tooth cut, and what it dented: metal pressed out of its place at the pressure of its hardness. */
  gouge(r, foe, item, wanted, layer) {
    const least = 0.5 * Math.min(1, lumpOf(item));
    if (!(wanted > least) || !(layer.mm3 > least)) return;
    const total = wanted + item.pending, smallest = SMALLEST_CUT * lumpOf(item);
    if (total < smallest || !item.solid || item.gouges >= MOST_GOUGES) {
      if (item.gouges >= MOST_GOUGES) this.loseMass(item, wanted);
      item.pending = Math.min(total, 4 * smallest);
      item.cutMm3 += item.gouges >= MOST_GOUGES ? wanted : 0;
      return;
    }
    const lost = this.subtract(foe, item, this.toolFor(r, item, layer, total), { by: r.machine.side, p: r.p });
    item.pending = clamp(total - lost, 0, 4 * smallest);
    if (!item.shredded) this.tearNeck(foe, item, mul(r.onItem.point(r.p), 1000), 1000 * length(r.j) / r.ms, r.p);
  }

  /**
   * The shape that takes about so many mm³ off. A tooth that was stopped cut only the first part of its way, at its
   * full depth; one that got through took a shaving over the whole length. Where the solid begins and ends in its way
   * is known from the layers, how full it is there is not: so it is tried, and tried again.
   */
  toolFor(r, item, { mm3, start = 0, stop = r.path.exit - r.path.entry }, wanted) {
    const { path, zone, frame, captured } = r;
    const share = clamp(wanted / mm3, 0.01, 1), from = path.entry + start - 0.03, span = stop - start + 0.06;
    const shape = (f, thin = 1) => {
      const deep = (captured ? Math.max(r.grab, 0.5) : f) * thin;
      return sectorTool(zone, frame, r.onItem, {
        from, to: from + Math.max(captured ? f * span : span, 0.02),
        outer: zone.r - path.depth * (1 - deep), inner: Math.max(zone.r - path.depth - 0.004, zone.root * 0.9),
      });
    };
    let lo = 0, hi = 1, f = clamp(share ** (captured ? 1 : 2 / 3), 0.03, 1);
    for (let k = 0; k < 5; k++) {
      const tool = shape(f), both = tool && item.solid.intersect(tool), got = both ? both.volume() : 0;
      both?.delete();
      if (k === 4 && got > 2 * wanted) { tool.delete(); return this.shaving(item, shape, f, wanted, wanted / got); }
      if (k === 4 || (got > 0.75 * wanted && got < 1.3 * wanted) || (f === 1 && got < wanted)) return tool;
      tool?.delete();
      if (got > wanted) hi = f; else lo = f;
      f = got > 0 ? clamp(f * wanted / got, lo + 0.1 * (hi - lo), hi - 0.1 * (hi - lo)) : (lo + hi) / 2;
      if (hi > 0.99 && f > 0.9) f = 1;
    }
    return null;
  }

  // A tooth as long as a door takes far more than the blow has paid for in its first two centimetres already: then it did not go in as deep.
  shaving(item, shape, f, wanted, thin) {
    for (let k = 0; k < 4; k++) {
      const tool = shape(f, thin), both = tool && item.solid.intersect(tool), got = both ? both.volume() : 0;
      both?.delete();
      if (got < 2 * wanted) return tool;
      tool.delete();
      thin *= wanted / got;
    }
    return null;
  }

  /**
   * Where a cut has left only a sliver, the blow itself tears it. The part beyond the cut has to be
   * pulled along through what is left of the section, and it takes its share of the force: half when
   * the cut is in the middle, little when it is near the end. q: mm in the item's frame.
   */
  tearNeck(machine, item, q, force, p) {
    const box = item.solid.boundingBox();
    for (let k = 0; k < 3; k++) {
      const size = box.max[k] - box.min[k];
      const beyond = Math.min(q[k] - box.min[k], box.max[k] - q[k]);
      if (size < 15 || beyond < 4) continue;
      const area = sectionOf(item.solid, k, q);
      if (!(area > 0) || area * item.material.uts > force * beyond / size) continue;
      const n = [0, 0, 0];
      n[k] = 1;
      const slit = slab(n, q, 0.4, 3 * Math.max(...sub(box.max, box.min)));
      const torn = item.solid.subtract(slit);
      if (torn.volume() >= LEAST * lumpOf(item)) this.forming?.cut(item, slit);
      slit.delete();
      if (torn.volume() < LEAST * lumpOf(item)) { torn.delete(); this.destroy(machine, item); return; }
      this.setSolid(item, torn);
      item.volume = torn.volume();
      this.freshMeshes.set(item, this.freshMeshes.get(item) ?? 0);
      this.fallApart(machine, item, p, 'cut');
      return;
    }
  }

  /** Takes a shape off an item, for good. Returns the volume that really went, mm³. */
  subtract(machine, item, tool, { by, p }) {
    if (!tool || !item.solid) return 0;
    const marked = tool.asOriginal(), most = tool.volume();
    tool.delete();
    const before = item.volume ??= item.solid.volume();
    item.fullVolume ??= before;
    let after;
    try {
      after = item.solid.subtract(marked);
    } catch {
      marked.delete();
      return 0;
    }
    const left = after.volume();
    const lost = before - left;
    // A shape that was folded into itself can come out of it inside out: more gone than the tool is big. Such a cut is none.
    if (!(lost > Math.min(1, lumpOf(item))) || !Number.isFinite(left) || left < 0 || lost > 1.01 * most + 1) {
      after.delete();
      marked.delete();
      return 0;
    }
    if (after.isEmpty()) {
      after.delete(); marked.delete();
      this.hooks.note(machine.side, { what: 'cut', item: item.id, by, mm3: lost, left: 0 });
      this.destroy(machine, item);
      return lost;
    }
    (item.toolIds ??= new Set()).add(marked.originalID());
    const inside = item.def.kind === 'part' ? [] : this.hurt.reached(item, marked);
    if (after.numTri() > 6000) {
      const lighter = after.simplify(0.15);
      after.delete();
      after = lighter;
    }
    this.setSolid(item, after);
    this.forming?.cut(item, marked);
    item.volume = left;
    item.gouges++;
    item.cutMm3 += lost;
    const k = left / before;
    item.mass = Math.max(item.mass * k, 1e-5);
    item.inertia = item.inertia.map((x) => x * k);
    this.trimHulls(item, marked);
    marked.delete();
    this.hooks.note(machine.side, { what: 'cut', item: item.id, by, mm3: lost, left: left / item.fullVolume });
    this.freshMeshes.set(item, (this.freshMeshes.get(item) ?? 0) + lost);
    if (left < LEAST * lumpOf(item) || k < 0.02) {
      this.destroy(machine, item);
      return lost;
    }
    if (lost > 30) this.fallApart(machine, item, p, 'cut');
    if (item.volume < 0.85 * (item.lastLook ?? item.fullVolume)) {
      this.lookBehind(item);
      if (item.body === item.link.body && (item.link.spin || item.link.rotor)) machine.refit(item.link);        // milled down it reaches less far
    }
    if (item.def.kind !== 'part') this.hurtComponent(machine, item, inside, { mm2: lost ** (2 / 3), at: p });
    machine.weigh(item.body);
    return lost;
  }

  setSolid(item, solid) {
    if (item.solid) item.crumbs ??= crumbsOf(item.solid);
    if (item.ownsSolid && item.solid) item.solid.delete();
    item.solid = solid;
    item.ownsSolid = true;
  }

  // The convex pieces the engine collides with are cut with the part (shapes.js).
  trimHulls(item, tool) {
    if (cutHulls(item, tool)) this.refreshColliders(item);
  }

  /** The pieces of an item (item.hulls) are others now: the engine gets them, and its own machine looks what it touches. */
  refreshColliders(item) {
    const { machine } = item;
    for (const r of machine.rubs.look(item)) this.hooks.note(machine.side, { what: 'rub', item: r.item.id, link: r.spin.link.id });
    if (!item.colliders.length) return;
    const enabled = item.colliders.some((c) => c.isEnabled());
    machine.dropItemColliders(item);
    machine.addItemColliders(item, item.body, this.bitsOf(item));
    if (!enabled) for (const c of item.colliders) this.box.enable(c, false);
  }

  bitsOf(item) {
    const { body, machine } = item;
    return body.loose ? looseBits(machine, body.clear) : machine.groupsFor(item.link, item);
  }

  /** If a cut went right through, the pieces part company. */
  fallApart(machine, item, p, why) {
    const parts = item.solid.decompose();
    // What was loose in it from the start, such as the inside of a letter, stays with it for as long as it is whole.
    if (parts.filter((solid) => !isCrumb(item, solid)).length < 2) { parts.forEach((x) => x.delete()); return; }
    this.partInto(machine, item, parts, p, why);
  }

  /** parts: solids that take the place of the item. The one that its joints hold stays the item, the others leave. */
  partInto(machine, item, parts, p, why) {
    const list = parts.map((solid) => ({ solid, volume: solid.volume(), joints: [], crumb: isCrumb(item, solid) })).sort((a, b) => b.volume - a.volume);
    // No bolt and no hub has hold of a crumb or of a chip, however near its middle that lies.
    const holds = list.filter((o) => !o.crumb && o.volume >= CHIP * lumpOf(item));
    for (const joint of item.joints) {
      if (joint.broken) continue;
      nearestPart(holds.length ? holds : list, mul(joint.at, 1000)).joints.push(joint);
    }
    list.sort((a, b) => b.joints.length - a.joints.length || b.volume - a.volume);
    const [main, ...others] = list;
    const whole = item.volume ?? list.reduce((s, part) => s + part.volume, 0);          // nobody has cut into it so far
    const mass = item.mass, inertia = item.inertia;
    const tough = item.def.tough;
    const made = [];
    for (const part of others) {
      const k = part.volume / whole;
      if (part.volume < CHIP * lumpOf(item) && !part.joints.length) { item.cutMm3 += part.volume; part.solid.delete(); continue; }   // a chip
      made.push(this.splitOff(machine, item, part, { mass: mass * k, inertia: inertia.map((x) => x * k ** (5 / 3)), tough: tough * k }));
    }
    const k = main.volume / whole;
    machine.build++;
    this.setSolid(item, main.solid);
    item.volume = main.volume;
    item.mass = mass * k;
    item.inertia = inertia.map((x) => x * k ** (5 / 3));
    item.toughLeft = (item.toughLeft ?? tough) * k;
    this.reshape(item);
    machine.weigh(item.body);
    this.lookBehind(item, made);
    for (const piece of made) piece.splitWhy = why;
    this.forming?.parted(item, made);
    if (made.length || item.joints.size) this.regroup(machine, item.body, { why, p, items: made });
  }

  /** What has been cut stands in the way of others only with what is left of it, and so do its pieces. */
  lookBehind(item, pieces = []) {
    item.lastLook = item.volume;
    const old = [...item.stops];
    for (const c of old) { c.a.stops.delete(c); c.b.stops.delete(c); }
    for (const c of old) {
      for (const part of [item, ...pieces]) {
        const [a, b] = c.a === item ? [part, c.b] : [c.a, part];
        if (!a.solid || !b.solid || a.solid.isEmpty() || b.solid.isEmpty()) continue;
        const found = inTheWay(asBlock(a), asBlock(b), c.n);
        if (!found) continue;
        const stop = { a, b, n: c.n, gap: found.gap, holds: found.holds };
        a.stops.add(stop);
        b.stops.add(stop);
      }
    }
    item.machine.build++;
  }

  // A second piece of an item: same id, its own solid, hulls and joints.
  splitOff(machine, item, part, { mass, inertia, tough }) {
    const piece = {
      ...item, uid: machine.items.length, piece: true, parent: item,
      solid: part.solid, ownsSolid: true, volume: part.volume, fullVolume: part.volume,
      mass, inertia, com: item.com, toughLeft: tough, absorbed: 0, pending: 0, spots: [],
      hulls: item.hulls, colliders: [], joints: new Set(part.joints), stops: new Set(), toolIds: new Set(item.toolIds),
    };
    machine.items.push(piece);
    item.link.items.push(piece);
    item.body.items.add(piece);
    for (const joint of part.joints) {
      item.joints.delete(joint);
      if (joint.a === item) joint.a = piece; else joint.b = piece;
    }
    this.reshape(piece, item.hulls);
    if (item.colliders.length || !item.link.virtual) {
      machine.addItemColliders(piece, piece.body, this.bitsOf(piece));
    }
    return piece;
  }

  /** New hulls and centre of mass for a solid that has become a different shape. */
  reshape(item, from = item.hulls) {
    const next = hullsWithin(item, from);
    if (next.length) item.hulls = next;
    const m = geometry.measure(geometry.meshOf(item.solid));
    if (m?.com?.every(Number.isFinite)) item.com = mul(m.com, 0.001);
    this.refreshColliders(item);
  }

  destroy(machine, item) {
    if (item.off) return;
    for (const joint of item.joints) this.breakJoint(joint);
    if (item.piece) this.freshMeshes.set(item, 0);          // the rest of it is still there
    else this.kill(machine, item, 'cut', `${item.id} was cut to pieces`);
    item.shredded = true;
    this.regroup(machine, item.body, { why: 'cut', p: item.body.toWorld(item.com) });
  }

  /** Sends the new shape of parts that were cut, a few times a second at most. */
  sendMeshes() {
    this.nextMesh = this.box.time + 0.1;
    for (const [item, lost] of this.freshMeshes) {
      this.freshMeshes.delete(item);
      if (item.piece) {          // still held by bolts of its own it is drawn with the rest
        const rest = item.off ? null : this.restOf(item.machine, item);
        if (rest && !this.freshMeshes.has(rest)) this.freshMeshes.set(rest, lost);
        continue;
      }
      if (!item.solid || item.shredded) continue;
      this.emit({
        e: 'cut', side: item.machine.side, item: item.id, body: item.body.name,
        mesh: this.meshOf(item), lost: round(lost / 1000, 2),
      });
    }
  }

  meshOf(item) {
    const halves = item.piece ? [] : item.machine.items.filter((i) => i.piece && i.id === item.id && i.body === item.body && !i.off && !i.shredded && i.solid);
    const shape = (i) => this.forming?.restOf(i) ?? i.solid;                 // the page bends it itself
    const solid = halves.length ? geometry.wasm().Manifold.union([item, ...halves].map(shape)) : shape(item);
    const tools = new Set([item, ...halves].flatMap((i) => [...i.toolIds ?? []]));
    const mesh = geometry.meshOf(solid);
    const packed = geometry.packMesh({ ...mesh, fresh: freshFaces(solid, tools, mesh.i.length / 3) });
    if (halves.length) solid.delete();
    return packed;
  }

  // -------------------------------------------------------------------------------------------
  // Wires in the way

  // The tooth has cut a groove from the outside in: wires that run through it are cut. What lies
  // behind metal that is still there isn't reached.
  cutWires(r, foe, item) {
    const power = this.power(foe);
    if (!power?.wiresNear) return;
    const { zone, frame, path } = r;
    const through = r.captured ? 0.6 : 1;
    const deep = path.depth * Math.max(r.grab, 0.2) * (r.reach ?? 1);
    const width = zone.to - zone.from;
    const reach = Math.max(0.002, deep / 2, Math.min(width / 2, COMB));
    // Side by side along the width of the tooth, as far as the thing that was struck goes.
    const spots = Math.max(1, Math.ceil(width / (2 * reach)));
    for (let n = 0; n < spots; n++) {
      const across = zone.from + width * (n + 0.5) / spots;
      for (let k = 0; k <= 6; k++) {
        const a = path.entry + (path.exit - path.entry) * through * k / 6;
        const p = add(frame.c, add(mul(frame.axis, across), mul(frame.at(a), zone.r - 0.5 * deep)));
        const axle = r.other.point(add(frame.c, mul(frame.axis, across)));
        this.cutWiresAt(foe, item.body, r.other.point(p), reach, axle, { by: r.machine.side, edge: r.edge, N: 1000 * length(r.j) / r.ms, speed: r.speed });
      }
    }
  }

  /**
   * q: a point in the frame of the body, axle: where the tooth turns, in the same frame. Metal in between covers a wire.
   * N: what the tooth is pushed with there, speed: m/s. A wire that hangs free has only its own weight to hold against
   * an edge: too slow, or too blunt, and it isn't cut but pulled out of its joint.
   */
  cutWiresAt(foe, body, q, radius, axle, { by, tool = null, edge = SHARP, speed = 0, N = speed ? 0 : Infinity }) {
    const power = this.power(foe);
    if (!power?.wiresNear || body.loose || !body.link) return;
    const at = mul(q, 1000);
    for (const index of power.wiresNear(body.link.index, at, radius * 1000) ?? []) {
      const w = power.wires?.[index], path = w?.wire.path;
      if (path?.length) w.cover = coverOf(foe, body, axle, mul(nearestOn(path, at), 0.001), { last: w.cover });
      if (w?.cover) continue;
      const how = N >= parts(edge, w).N || speed >= parts(edge, w).v ? 'cut' : speed >= CATCHES ? 'pulled' : null;
      if (!how) continue;
      power.cutWire(index, how, at);
      this.hooks.note(foe.side, { what: 'wire', wire: index, by });
    }
    const { cause } = this.hurt;
    this.hurt.comb(foe, body, q, radius, axle, { by, name: tool ?? cause.tool ?? 'a tooth' });
    this.hurt.cause = cause;
  }

  /** Teeth passing close to a machine take loose loops of wire with them, metal or no metal. */
  combWires(machine, foe) {
    if (!this.power(foe)?.wiresNear) return;
    for (const link of machine.links) {
      const rotor = link.spin ?? link.rotor;
      if (!rotor?.zones?.length) continue;
      const axis = link.body.dirToWorld(link.axis);
      // A leg on a crank turns against the crank and stands upright in the box: it combs nothing.
      const inBox = link.spin ? Infinity : Math.abs(dot(link.body.ang, axis));
      const speed = Math.min(Math.abs(machine.w[link.index]), inBox) * rotor.reach;
      if (speed < CATCHES) continue;
      const c = link.body.toWorld(link.at);
      for (const zone of rotor.zones) {
        zone.passing = { speed, edge: edgeOf(zone, machine.w[link.index]) };
        for (const body of foe.bodies) {
          if (body.loose || !body.link || !body.items.size) continue;
          this.combZone(zone, c, axis, body, foe, machine, link.id);
        }
      }
    }
  }

  combZone(zone, c, axis, body, foe, machine, name) {
    const away = reject(sub(body.com, c), axis);
    if (length(away) > zone.r + 0.7) return;
    // A bare linkage can be beside a wide drum for thousands of samples. Nothing on this
    // body can be caught in that case. An alternate power model may not expose a wire list.
    const wires = this.power(foe).wiresOn?.(body.link.index);
    if (wires?.length === 0 && !this.hurt.canCatch(foe, body)) return;
    const mid = normalize(away, perpendicular(axis));
    const side = cross(axis, mid);
    // A drum is a hundred millimetres wide and still reaches no deeper than its teeth: many small spots
    // along its width, not one big ball that cuts what lies under a plate.
    const width = zone.to - zone.from;
    const spots = Math.max(1, Math.ceil(width / (2 * COMB)));
    for (let n = 0; n < spots; n++) {
      const middle = addScaled(c, axis, zone.from + width * (n + 0.5) / spots);
      const axle = body.toLocal(middle);
      for (let k = -4; k <= 4; k++) {
        const a = k * 0.17;
        const p = add(middle, mul(add(mul(mid, Math.cos(a)), mul(side, Math.sin(a))), zone.r - 0.25 * zone.toothH));
        const q = body.toLocal(p);
        if (this.isBuried(body, q)) continue;
        this.cutWiresAt(foe, body, q, clamp(width / 2, 0.003, COMB), axle, { by: machine.side, tool: name, ...zone.passing });
      }
    }
  }

  isBuried(body, q) {
    for (const item of body.items) for (const h of item.hulls) if (h.inside(q[0], q[1], q[2])) return true;
    return false;
  }

  // -------------------------------------------------------------------------------------------
  // Loads through joints and axles

  /**
   * Sends a force through the structure (loads.js works out who carries what). f and at are in the item's own
   * frame, turned says how far its rotor had turned.
   */
  stress(machine, item, f, at, ms, cause, turned = null) {
    const { body } = item;
    if (body.items.size < 2 && !body.spins.length) return;
    let left = 1;
    const broken = [];
    for (let round = 0; round < 10 && left > 0.15; round++) {
      const net = new Net(machine, body, item, mul(f, left), at, ms, turned);
      if (net.nodes.length < 2) break;
      const over = this.check(net, cause);
      if (!round) this.shake(machine, net, item, ms, cause);
      if (!over.length) break;
      for (const o of over) {
        if (this.loosen(machine, item, o, turned === null ? at : null)) continue;
        this.breakJoint(o.joint);
        broken.push(o);
      }
      // Tearing a joint takes time and gives way, so the rest sees a little less.
      left *= 0.85;
    }
    if (broken.length) this.letGo(machine, body, item, broken, { force: f, ms, cause });
  }

  /** Of a row of bolts the hardest pressed go first, and the others may hold. at: where the blow landed, or null. */
  loosen(machine, item, { joint, edge, share, load, holds, cause }, at) {
    const direct = at && (joint.a === item || joint.b === item);
    const went = giveWay(joint, edge, direct ? sub(at, joint.at) : null, share);
    if (!went) return false;
    this.tellBolts(machine, joint, went, `${kN(load)} on a joint that holds ${kN(holds)}`, cause);
    return true;
  }

  tellBolts(machine, joint, { gone, left, at }, why, cause = {}) {
    const all = gone + left, size = joint.size ?? 'bolts';
    const still = left === 1 ? 'One still holds it' : left ? `${left} still hold it` : 'Nothing holds it any more';
    const say = `${joint.a.id} to ${joint.b.id}: ${gone} of ${all} ${size} went, ${why}. ${still}`;
    const spot = joint.a.body.toWorld(at);
    this.emit({ e: 'bolt', side: machine.side, item: joint.a.id, items: [joint.a.id, joint.b.id], gone, left, size, at: tidy(spot), say });
    this.hooks.note(machine.side, { what: 'bolt', item: joint.a.id, a: joint.a.id, b: joint.b.id, gone, left, joint, say, by: cause?.by ?? null });
  }

  /** Bolts that a rotor out of true has worked at until they broke (hurt.js). */
  shakeLoose(machine, item, joint, N, rotor) {
    const why = `worked loose by ${rotor}, which runs out of true and shakes it with ${kN(N)}`;
    const went = giveWay(joint, { force: mul(joint.dir, N), n: joint.dir }, null, 1.01);
    const n = boltsLeft(joint) || 1;
    this.tellBolts(machine, joint, went ?? { gone: n, left: 0, at: joint.at }, why);
    if (went) return;
    this.breakJoint(joint);
    this.regroup(machine, item.body, { why: 'bolts', p: item.body.toWorld(joint.at), cause: { by: null, own: true } });
  }

  breakJoint(joint) {
    joint.broken = true;
    joint.a.machine.build++;
  }

  /** Which joints carry more than they can? Also adds up the wear of loads above 60%. */
  check(net, cause) {
    const over = [];
    for (const e of net.joints) {
      const { joint } = e;
      const crushed = e.shear / e.most.shear > 1;
      const out = e.sliding ? net.walk(e) || crushed : net.shareOf(e) > 1;
      const share = e.sliding ? Math.max(e.first, e.shear / e.most.shear) : net.shareOf(e);
      const felt = out ? share : Math.min(share, 1);
      if (felt > this.maxStress.share) this.maxStress = { share: felt, joint, t: this.box.time };
      if (share > 0.6) {
        joint.tired = Math.min(1, joint.tired + 0.15 * ((Math.min(share, 1.2) - 0.6) / 0.4) ** 2);
        joint.worst = Math.max(joint.worst ?? 0, share);
      }
      if (out) over.push({ joint, edge: e, share, ...net.loadOn(e), slid: !!e.sliding && !crushed, cause });
    }
    over.sort((p, q) => q.share - p.share);
    // Whatever is far beyond its limit goes at once; otherwise the weakest goes first.
    return over.filter((o, i) => i === 0 || o.share > 1.6);
  }

  // Electronics, solder and plugs feel acceleration. Rubber mounts stretch the blow out.
  shake(machine, net, item, ms, cause) {
    const power = this.power(machine);
    if (!power?.jolt) return;
    net.nodes.forEach((node, i) => {
      if (node.dead || node.def.sticker) return;
      let soft = Infinity;
      for (const j of node.joints) if (!j.broken) soft = Math.min(soft, j.soft);
      if (!Number.isFinite(soft)) soft = 0;
      const mild = ms / (ms + soft);
      let g = length(net.accel[i]) / G * mild;
      // The item that is struck moves before the rest of the machine has caught up.
      if (node === item) g *= clamp((ms + FLEX_MS) / ms, 1, 4);
      if (g > 40) power.jolt(node.index, g, ms + soft);
    });
    void cause;
  }

  letGo(machine, body, item, broken, { force, ms, cause }) {
    const first = broken[0];
    const held = clamp(first.holds / Math.max(first.load, 1), 0, 1);
    for (const o of broken) this.noteJoint(machine, item, o);
    const free = this.regroup(machine, body, { why: null, broken, cause });
    // The rest of the machine was only pulled along until the joint let go. What it didn't get
    // stays with the piece that came off, up to the speed of whatever hit it.
    const flyer = free.find((b) => b.items.has(item));
    if (!flyer) return;
    const j = mul(force, ms / 1000);
    const dir = normalize(body.dirToWorld(j));
    const fast = Math.min(cause.speed ?? 10, this.box.fastest);
    const room = Math.max(0, fast - dot(flyer.vel, dir)) * flyer.mass;
    const extra = Math.min(length(j) * (1 - held), 0.8 * room);
    if (!(extra > 0) || cause.own) return;
    flyer.impulse(mul(dir, extra), flyer.com);
    body.impulse(mul(dir, -extra), body.com);
    flyer.write();
    body.write();
  }

  noteJoint(machine, item, { joint, load, holds, slid, cause, weakest = joint.weakest }) {
    const other = joint.a === item ? joint.b : joint.a;
    this.hooks.note(machine.side, {
      what: 'joint', item: item.id, other: other.id, a: joint.a.id, b: joint.b.id, joint, load, holds,
      weakest, slid, worn: joint.tired > 0.3, by: cause?.by ?? null, own: !!cause?.own, J: cause?.J ?? 0, with: cause?.with ?? null,
    });
  }

  /**
   * The axle of a link takes what the blow leaves after turning the rotor. f, at: link body's frame.
   * flexed: ms already holds the give of the structure.
   */
  loadAxle(machine, link, f, at, ms, dOmega, J, flexed = false) {
    const power = this.power(machine);
    if (!power || link.loose || !link.parent) return;
    if (Math.abs(dOmega) > 0.5) power.shock?.(link.index, dOmega, ms);
    // The tooth's force first has to move the rotor itself; the axle only feels what it takes to
    // drag the rest of the machine along, spread over the time the mounts and plates give.
    const carrier = link.virtual ? link.body : link.parentBody ?? link.parent.body;
    const own = link.items.reduce((sum, i) => sum + (i.off ? 0 : i.mass), 0);
    if (!link.virtual) f = this.atPivot(link, f, at, own);
    const rest = link.virtual ? carrier.mass - own : carrier.mass;
    const long = flexed ? ms : ms + FLEX_MS * Math.cbrt(carrier.mass / 13.6);
    const side = length(reject(f, link.axis)) * Math.max(rest, 0) / (rest + own) * ms / long;
    if (side > 200) power.sideLoad?.(link.index, side, long, dot(sub(at, link.at), link.axis), J);
  }

  /** What hangs on a fast rotor pulls at its pin with m·ω²·r, without any blow. */
  swingOut(machine) {
    const power = this.power(machine);
    if (!power?.swingOut) return;
    for (const link of machine.links) {
      const rotor = link.parent;
      if (!link.joint || link.loose || link.type !== 'hinge' || !rotor?.rotor?.fast || rotor.loose) continue;
      const { body } = link;
      const axis = rotor.body.dirToWorld(rotor.axis);
      const rate = dot(rotor.body.ang, axis);
      const out = length(reject(sub(body.com, rotor.body.toWorld(rotor.at)), axis));
      const N = body.mass * rate * rate * out;
      if (N > 200) power.swingOut(link.index, N, Math.abs(rate) * 30 / Math.PI);
    }
  }

  /**
   * What of a blow on an arm or flail reaches its pivot. It is free to swing, so a blow turns it, and its middle moves
   * along: only what that doesn't use up pulls at the pin. Struck where a hammer balances (two thirds down a plain
   * bar) the pin feels nothing, struck at the pin all of it, and beyond the end even the other way round.
   */
  atPivot(link, f, at, own) {
    const { axis, def } = link;
    if (link.type === 'slide' || !(def.axisInertia > 0)) return f;
    const middle = reject(sub(def.com ?? link.at, link.at), axis);
    const turn = dot(cross(sub(at, link.at), f), axis) / def.axisInertia;           // rad/s² about the pivot
    const left = sub(f, mul(cross(axis, middle), own * turn));
    return add(reject(left, axis), mul(axis, dot(f, axis)));
  }

  // -------------------------------------------------------------------------------------------
  // Knocks: robots, walls and floor running into each other

  settleKnock({ parts, ns, energy, a, b }) {
    const one = a.machine ?? null, two = b.machine ?? null;
    const best = parts.reduce((x, y) => (y.energy > x.energy ? y : x));
    const itemA = this.itemOf(best.a, best.p), itemB = b.body ? this.itemOf(best.b, best.p) : null;
    if (!itemA) return;
    const surface = b.surface ? this.box.surfaceAt(b, best.p) : null;
    const matA = best.a.spin ? best.a.material : itemA.material;
    const matB = surface ?? (best.b.spin ? best.b.material : itemB?.material) ?? matA;
    // How long it takes to stop is a question of the mass that has to stop. A light arm that lands with the machine
    // behind it is pushed on by that machine for as long as its frame takes to give.
    const light = Math.min(itemA.body.mass, itemB?.body.mass ?? Infinity);
    const behind = clamp(ns / Math.max(best.speed, 0.1), light, Math.max(light, togetherMass(best.a, best.b)));
    const flex = FLEX_MS * Math.cbrt(behind / 13.6);
    const ms = Math.max(matA.contact, matB.contact) + flex;
    let how = surface ? (surface.id === 'floor' ? 'floor' : 'wall') : 'slam';
    const toB = matA.hardness / (matA.hardness + matB.hardness);
    const push = mul(best.n, ns * 1000 / ms);

    const { J, N } = between(one, two), small = Math.min(J, 1);                // a small machine is hurt by less, a big one's metal is no harder
    if (energy > 12 * small || ns * 480 > 6000 * Math.min(N, 1)) {
      if (this.pierce(best, itemA, itemB, matA, matB, energy, ns, surface)) how = 'pierce';
    }
    this.reportKnock({ one, two, itemA, itemB, best, energy, ns, how, matA, matB, push });
    if (how === 'floor') this.floor?.hit({ at: best.p, n: best.n, J: ns, ms, E: energy, a: patchOf(parts) });
    if (energy < 3 * small) return;
    const other = (mine, theirs) => (surface ? { from: `the ${how}` } : { by: theirs?.side ?? null, tool: mine?.id ?? 'the other machine' });

    const by = (m) => (m && m !== one ? m.side : null);
    const speed = best.speed;
    if (!itemA.off || itemA.body.loose) {
      this.hurt.because({ J: energy, at: best.p, ...other(itemB, two) });
      this.absorb(itemA, STAYS * energy * (1 - toB), how === 'slam' ? 'a ram' : `the ${how}`, by(two), { speed, dir: best.n }, this.frameOf(itemA).point(best.p));
      this.pushItem(one, best.a, itemA, push, best.p, ms, { by: two ? two.side : null, J: energy, with: itemB?.id ?? how, speed });
    }
    if (itemB && two && (!itemB.off || itemB.body.loose)) {
      this.hurt.because({ J: energy, at: best.p, ...other(itemA, one) });
      this.absorb(itemB, STAYS * energy * toB, 'a ram', one ? one.side : null, { speed, dir: mul(best.n, -1) }, this.frameOf(itemB).point(best.p));
      this.pushItem(two, best.b, itemB, mul(push, -1), best.p, ms, { by: one ? one.side : null, J: energy, with: itemA.id, speed });
    }
    this.hurt.because(null);
  }

  // Sends a force (world) into a machine through one of its items.
  pushItem(machine, owner, item, force, p, ms, cause) {
    if (!machine) return;
    const frame = this.frameOf(item), pose = poseOf(item.body);
    const link = owner.spin?.link ?? (item.body.link?.joint ? item.body.link : null);
    if (link) this.loadAxle(machine, link, pose.dir(force), pose.point(p), ms, 0, cause.J ?? Infinity, true);
    this.stress(machine, item, frame.dir(force), frame.point(p), ms, cause, frame.turned);
  }

  reportKnock({ one, two, itemA, itemB, best, energy, ns, how, push }) {
    const loose = (i) => i?.body.loose;
    // Who did it: the machine that was moving towards the contact faster, unless the other had just thrown it there.
    let by = null, on = one, item = itemA, tool = null;
    if (two && one !== two) {
      const va = -dot(before(best.a, best.p), best.n), vb = dot(before(best.b, best.p), best.n);
      const thrown = (m) => this.box.time - (m.thrown ?? -9) < 0.7;
      const aStruck = thrown(one) === thrown(two) ? vb > va : thrown(one);
      [by, on, item, tool] = aStruck ? [two, one, itemA, itemB] : [one, two, itemB, itemA];
    }
    const record = {
      e: 'hit', by: by && !by.prop ? by.side : null, on: on?.side ?? null, item: item?.id ?? null, with: tool?.id ?? null,
      at: tidy(best.p), dir: tidy(by === one ? mul(best.n, -1) : best.n), J: round(energy, 1), Ns: round(ns, 2), how,
      sparks: best.speed > 5 && !!(best.a.material?.sparks || itemA.material.sparks) && (how !== 'wall'),
    };
    if (loose(itemA) || loose(itemB)) record.loose = true;
    this.hooks.hit({ ...record, t: this.box.time, force: length(push), foe: on, machine: by, cutJ: 0, speed: best.speed });
    if (energy < 6 * between(one, two).N) return;
    const key = `k:${record.by}:${record.on}:${how}`;
    const last = this.lastEvent.get(key) ?? { t: -1, J: 0 };
    if (this.box.time - last.t < 0.08 && energy < 2 * last.J) return;
    this.lastEvent.set(key, { t: this.box.time, J: energy });
    this.emit(record);
  }

  /** A tool that was pressed in (press.js): the same event as a blow, how 'crush', with the N it was pressed with and the mm it went in. */
  reportPress({ tool, wall, p, dir, J, N, x }) {
    const record = {
      e: 'hit', by: tool.machine.side, on: wall.machine.side, item: wall.id, with: tool.id, at: tidy(p), dir: tidy(dir),
      J: round(J, 1), Ns: round(N * STEP, 2), N: Math.round(N), mm: round(x, 1), how: 'crush', sparks: false, w: Math.max(2, Math.round(1.2 * x)),
    };
    this.hooks.hit({ ...record, t: this.box.time, force: N, foe: wall.machine, machine: tool.machine, cutJ: J, speed: 0 });
    this.emit(record);
  }

  /**
   * A point goes in, a face doesn't: what the two of them do to each other is worked out from their real shapes and their
   * hardness (imprint.js). The share of a small ball around the place that is filled tells flats from anything else
   * beforehand, because that costs less: a face fills half, an edge a quarter, a corner an eighth, a spike hardly anything.
   */
  pierce(best, itemA, itemB, matA, matB, energy, ns, surface) {
    if (surface) return false;
    const { L } = between(best.a.machine, best.b.machine), p = best.p;
    const fa = this.filled(itemA, p, L), fb = this.filled(itemB, p, L);
    if (fa === null || fb === null || Math.min(fa, fb) > 0.4) return false;
    const one = deeper(this, { p, n: best.n, itemA, itemB, L }, { J: 0.6 * energy });
    if (!one) return false;
    const { tool: tip, wall, way, x, share } = one, deep = x / 1000;
    const key = `${wall.uid}:${wall.machine.side}`;
    const old = this.pierced.get(key);
    const same = old && distance(old.at, wall.body.toLocal(p)) < 0.01 * L;
    if (x < 0.5 * L || (same && deep < old.deep + 0.001 * L)) return false;
    this.pierced.set(key, { at: wall.body.toLocal(p), deep });
    this.hurt.because({ by: tip.machine.side, tool: tip.id, J: energy, at: p, through: [] });
    const lost = this.subtract(wall.machine, wall, printOf(tip, one.tip, seenBy(this.frameOf(tip), way), seenBy(this.frameOf(wall), way), x, L), { by: tip.machine.side, p });
    if (!(lost > 0)) return false;
    this.wearPoint(tip, one.tip.edge, wall.material, 0.6 * energy, x, p);
    this.hurt.cause.through.push(wall.id);
    this.behind(wall, addScaled(p, way.z, deep), 0.4 * energy * share, tip.machine.side, deep);
    return true;
  }

  filled(item, p, L = 1) {
    if (!item?.solid) return null;
    const { Manifold } = geometry.wasm();
    const q = mul(this.frameOf(item).point(p), 1000);
    const ball = Manifold.sphere(6 * L, 12).translate(q);
    const all = ball.volume();
    const both = ball.intersect(item.solid);
    const share = both.volume() / all;
    ball.delete();
    both.delete();
    return share > 0.002 ? share : null;
  }

  /** What the point meets once it is through. */
  behind(wall, tip, joules, by, deep) {
    const q = wall.body.toLocal(tip);
    for (const item of wall.body.items) {
      if (item === wall || item.off || item.def.sticker) continue;
      if (item.hulls.some((h) => h.inside(q[0], q[1], q[2]))) this.absorb(item, joules, 'a spike', by, {}, q);
    }
    // From the point itself: metal it has not gone through still covers what is behind.
    this.cutWiresAt(wall.machine, wall.body, q, Math.min(deep / 2, 0.006), q, { by, N: Infinity });
  }

  // -------------------------------------------------------------------------------------------
  // Energy taken in

  /** at: where it was struck, in the frame of the item. Without it the whole of it takes it in, as in a fire. */
  absorb(item, joules, what, by, r, at = null) {
    if (!(joules > 0) || item.shredded) return;
    if (at && item.def.kind === 'part' && item.solid) { this.soak(item, joules, what, by, r, mul(at, 1000)); return; }
    const tough = Math.max(item.toughLeft ?? item.def.tough ?? 50, 0.5);
    // Below its elastic limit a part springs back and is none the worse for it. Char doesn't.
    const felt = what === 'fire' ? joules : joules - ELASTIC * tough;
    if (!(felt > 0)) return;
    item.absorbed += felt;
    if (item.def.kind !== 'part') {
      const burnt = what === 'fire';
      // Where the inside is known, it is a question of what was hit there.
      const known = at && !burnt && this.hurt.struck(item, felt, mul(at, 1000), what);
      if (!known && item.def.kind === 'battery' && item.absorbed > 0.5 * tough) this.ignite(item.machine, item, by);
      if (!known && item.absorbed > tough && !item.dead) {
        this.kill(item.machine, item, burnt ? 'burnt' : 'hit', burnt
          ? `${item.id} burnt in the fire of ${r.from}`
          : `${item.id} took ${Math.round(item.absorbed)} J, it stands ${Math.round(tough)}`, by);
        // A wheel with a cracked core still turns, but it gives way under the load and grips badly.
        const spin = item.def.kind === 'wheel' ? item.link.spin : null;
        if (spin) spin.worn = Math.min(spin.worn ?? 1, CRACKED_WHEEL);
      }
      // Fire chars a thing where it sits; it takes a blow to knock it off.
      if (!burnt && item.absorbed > 3 * tough && !item.off && (item.def.kind === 'wheel' || item.link.items.length > 1)) {
        for (const joint of item.joints) this.breakJoint(joint);
        this.regroup(item.machine, item.body, { why: 'broke', p: item.body.toWorld(item.com) });
        item.absorbed = 0;
      }
      return;
    }
    if (item.absorbed <= tough) return;
    this.hooks.note(item.machine.side, { what: 'part', item: item.id, J: item.absorbed, tough, by, why: what });
    item.absorbed = 0;
    this.breakPart(item, r);
  }

  /** A blow on a part, q: where, in mm. */
  soak(item, joules, what, by, r, q) {
    const all = item.toughLeft ?? item.def.tough ?? 50;
    if (joules < ELASTIC * Math.min(all, 1)) return;
    const spot = this.spotOn(item, q, all);
    const felt = joules - ELASTIC * spot.tough;
    if (!(felt > 0)) return;
    spot.J += felt;
    item.sore = Math.max(item.sore ?? 0, Math.min(1, spot.J / spot.tough));
    if (spot.J <= spot.tough) return;
    this.hooks.note(item.machine.side, { what: 'part', item: item.id, J: spot.J, tough: spot.tough, by, why: what });
    item.spots = item.spots.filter((s) => s !== spot);
    this.breakPart(item, r, spot);
  }

  /**
   * The place on a part that takes a blow in: what it stands there, and what it has had there already. A rotor is struck
   * on the circle it sweeps, where at that moment there may be nothing of it: then it is the place nearest to that.
   */
  spotOn(item, q, all) {
    item.spots ??= [];
    const { min, max } = item.solid.boundingBox();
    q = q.map((x, k) => clamp(x, min[k], max[k]));
    let spot = null, least = Infinity;
    for (const s of item.spots) {
      const d = distance(s.at, q);
      if (d < least) { least = d; spot = s; }
    }
    if (!spot || (least > NEAR && item.spots.length < MOST_SPOTS)) item.spots.push(spot = { at: q, J: 0, cuts: -1, tough: 0 });
    if (spot.cuts !== item.gouges) {
      const { Manifold } = geometry.wasm();
      const ball = Manifold.sphere(NEAR, 12);
      const here = ball.translate(spot.at), near = here.intersect(item.solid);
      const share = clamp(near.volume() / Math.max(item.volume ??= item.solid.volume(), 1), 0, 1);
      for (const m of [ball, here, near]) m.delete();
      spot.cuts = item.gouges;
      spot.tough = Math.max(all * share, 0.5);
    }
    return spot;
  }

  /**
   * A part has had more than it can take: hard brittle stuff shatters, tough stuff tears. At a spot the tear is as long
   * as the stuff that gave way: through a rail, but not right across a plate.
   */
  breakPart(item, r, spot = null) {
    if (!item.solid) return;
    const { machine } = item;
    if (item.solid.isEmpty()) { this.destroy(machine, item); return; }       // milled and burnt down to nothing
    const brittle = item.material.brittle ?? 0;
    const p = r?.p ?? item.body.toWorld(item.com);
    const q = spot ? spot.at : mul(this.frameOf(item).point(p), 1000);
    const cuts = brittle > 0.5 ? 1 + Math.floor(this.hooks.random() * 3) : 1;
    if (r?.dir && spot) this.hurt.splinters(item, p, r.dir, SPLINTERS * (0.3 + brittle) * spot.J, 1 + cuts);
    const box = item.solid.boundingBox();
    const size = sub(box.max, box.min);
    const longest = size.indexOf(Math.max(...size));
    let solid = item.solid;
    let mine = false;
    for (let k = 0; k < cuts; k++) {
      // Tears run across the length of a part; cracks go any which way through the point struck.
      let n = [0, 0, 0];
      n[longest] = 1;
      const wild = brittle > 0.5 ? 1.2 : 0.25;
      n = normalize(add(n, [this.hooks.random() - 0.5, this.hooks.random() - 0.5, this.hooks.random() - 0.5].map((x) => x * wild)));
      const edge = clamp(q[longest], box.min[longest] + 0.15 * size[longest], box.max[longest] - 0.15 * size[longest]);
      const through = [...q];
      through[longest] = edge;
      const slit = slab(n, through, spot ? 1.5 : 0.4, spot && brittle <= 0.5 ? 2.6 * NEAR : 2 * Math.max(...size));
      const next = solid.subtract(slit);
      slit.delete();
      if (mine) solid.delete();
      solid = next;
      mine = true;
    }
    if (solid.volume() < LEAST * lumpOf(item)) {            // a splinter stays as it is when it lies in the box, and is gone when it was still on the machine
      if (mine) solid.delete();
      if (!item.off) this.destroy(machine, item);
      return;
    }
    this.setSolid(item, solid);
    item.volume = solid.volume();
    item.gouges++;
    item.toolIds ??= new Set();
    this.freshMeshes.set(item, this.freshMeshes.get(item) ?? 0);
    this.fallApart(machine, item, p, 'broke');
  }

  /** inside: the organs the cut went into, from hurt.js. */
  // hole: { mm2, at }: how big it is and where in the box, for what is under pressure or full of something
  hurtComponent(machine, item, inside, hole) {
    if (hole.at) this.power(machine)?.holed?.(item.def.index, { mm2: hole.mm2, at: mul(this.frameOf(item).point(hole.at), 1000) });
    if (inside.length) this.hurt.cut(item, inside);
    else if (item.def.kind === 'battery' && item.cutMm3 > 60 && !this.hurt.anatomy(item)) { this.ignite(machine, item); return; }
    const gone = item.cutMm3 / Math.max(item.fullVolume, 1);
    if (item.def.kind === 'wheel') {
      const spin = item.link.spin;
      if (spin) this.tread?.holed(spin, hole);
      if (spin) spin.worn = Math.min(item.bare ? spin.worn ?? 1 : 1, clamp((item.dead ? CRACKED_WHEEL : 1) - 1.2 * gone, 0.15, 1));
      if (gone > 0.45) this.absorb(item, 1e6, 'cuts', null, {});
      return;
    }
    if (gone > 0.25 && !item.dead) this.kill(machine, item, 'cut', `${item.id} is cut open: ${Math.round(100 * gone)}% of it is gone`);
  }

  kill(machine, item, why, say, by = null) {
    if (item.dead) return;
    item.dead = true;
    this.hooks.note(machine.side, { what: 'dead', item: item.id, why, say, by });
    const power = item.piece ? null : this.power(machine);
    if (item.def.kind === 'part') return;
    this.emit({ e: 'dead', side: machine.side, item: item.id, why, say });
    power?.killItem?.(item.index, why);
  }

  // -------------------------------------------------------------------------------------------
  // Fire

  ignite(machine, item, by = null) {
    if (item.burning || !machine) return;
    item.burning = true;
    const start = this.box.time;
    // A holed lithium cell hisses and smokes for a second or two before it takes fire.
    this.fires.push({ machine, item, start, flame: start + 0.8 + this.hooks.random() * 1.6, out: start + 26, on: false });
    this.emit({ e: 'smoke', side: machine.side, item: item.id });
    this.hooks.note(machine.side, { what: 'fire', item: item.id, by });
  }

  /** Cells that took fire by themselves (a short, too much current): the electrics tell us. */
  spreadFire(machine, id) {
    const item = machine.items.find((i) => i.id === id && !i.piece);
    if (!item || item.burning) return;
    item.burning = true;
    const now = this.box.time;
    this.fires.push({ machine, item, start: now, flame: now, out: now + Math.max(20, burnsFor(item)), on: true, dies: 0 });
    this.hooks.note(machine.side, { what: 'fire', item: item.id, by: null, own: true });
  }

  burn(dt) {
    const now = this.box.time;
    for (const fire of this.fires) {
      const { machine, item } = fire;
      if (now < fire.flame || now > fire.out) continue;
      if (!fire.on) {
        fire.on = true;
        fire.dies = now + burnsFor(item);
        this.emit({ e: 'fire', side: machine.side, item: item.id });
      }
      if (fire.dies && now > fire.dies) {
        fire.dies = 0;
        this.kill(machine, item, 'burnt', `${item.id} burnt out after its cells were holed`);
      }
      this.scorch(fire, dt);
    }
    this.fires = this.fires.filter((f) => now <= f.out);
  }

  // Lithium fire: whatever is within a hand's width chars. Metal conducts the heat away; plastic,
  // foam and electronics don't, and lose up to 25 J of their toughness a second: a small
  // controller is gone in about a second, a tyre holds out for most of the fire. That is for a pack
  // of 100 Wh. What burns grows with what is in it, the flames with the cube root of that.
  scorch({ machine, item }, dt) {
    const c = item.com, { cells = 6, Ah = 4.5 } = item.def.spec ?? {};
    const big = Math.cbrt(clamp(3.7 * cells * Ah / 100, 0.05, 1000));
    const reach = 0.1 * big, heat = 25 * big * big, own = 0.02 * big;
    for (const other of item.body.items) {
      if (other === item || other.off) continue;
      const gap = distance(other.com, c) - own;
      if (gap > reach) continue;
      const metal = ['steel', 'aluminium', 'titanium'].includes(other.material.family) && other.def.kind === 'part';
      if (metal) continue;
      this.absorb(other, heat * dt * clamp(1 - gap / reach, 0, 1), 'fire', null, { from: item.id });
    }
    const power = this.power(machine);
    if (!power?.wiresNear || item.body.loose || this.hooks.random() > 0.12) return;
    for (const index of power.wiresNear(item.body.link?.index ?? 0, mul(c, 1000), 30 * big) ?? []) {
      power.cutWire(index, 'melted');
      return;
    }
  }

  /**
   * A bottle that splits. Most of the gas roars off through the tear; about a third of what it gives off goes into the
   * shell and whatever stands next to it, each by the part of the horizon it fills as seen from the bottle.
   */
  blast(machine, id, joules) {
    const tank = machine.items.find((i) => i.id === id && !i.piece);
    if (!tank) return;
    const c = tank.body.toWorld(tank.com);
    for (const other of [...machine.items]) {
      if (other === tank || other.off || !other.body) continue;
      const gap = Math.max(distance(other.body.toWorld(other.com), c), 0.03);
      if (gap > 0.3) continue;
      const wide = (other.def.mass / 1000 / Math.max(other.material.density ?? 2.7, 0.5)) ** (2 / 3) * 1.5;      // m² facing it
      this.absorb(other, joules / 3 * Math.min(0.3, wide / (4 * Math.PI * gap * gap)), 'burst', null, { from: id });
    }
    tank.absorbed += joules;
    for (const joint of tank.joints) this.breakJoint(joint);
    this.regroup(machine, tank.body, { why: 'broke', p: c, cause: { by: null, own: true } });
  }

  // -------------------------------------------------------------------------------------------
  // Pieces that come off

  /** Links whose axle broke or whose latch let them go. */
  releaseBroken() {
    for (const machine of this.machines) {
      const power = this.power(machine);
      const list = power?.broken;
      if (!list?.length && !list?.size) continue;
      const links = [...list];
      if (Array.isArray(list)) list.length = 0; else list.clear?.();
      for (const index of links) this.releaseLink(machine, machine.links[index]);
    }
  }

  releaseLink(machine, link) {
    if (!link || link.loose || !link.parent) return;
    const items = link.items.filter((i) => i.body === link.body && !i.off);
    this.hooks.note(machine.side, { what: 'axle', link: link.id, items: items.map((i) => i.id) });
    if (link.virtual) {
      // A wheel that went before its shaft did has left only its hub to fall.
      const bare = link.def.wheel && !items.some((i) => i.def.kind === 'wheel');
      const what = bare ? ids(items).join(', ') : link.id;
      if (items.length) this.detach(machine, link.body, items, { why: 'broke', say: `${what} is off: its axle is gone` });
      return;
    }
    const from = link.parentBody ?? link.parent.body;
    machine.freeLink(link);
    link.body.loose = true;
    link.body.clear = false;
    link.body.freed = this.box.time;
    this.loose.push(link.body);
    this.changeBits(link.body);
    for (const i of items) i.off = true;
    void from;
    this.emit({ e: 'off', side: machine.side, items: ids(items), body: link.body.name, why: 'broke', say: `${link.id} is off` });
    for (const i of items) this.lose(machine, i, 'broke');
    this.power(machine)?.drop?.(items.map((i) => i.index));
  }

  /**
   * Looks at what is still connected on a body and lets the rest go.
   * Returns the new loose bodies.
   */
  regroup(machine, body, { why, broken = [], p, cause } = {}) {
    const items = [...body.items].filter((i) => !i.def.sticker);
    const islands = islandsOf(items, (item) => [...item.joints, ...machine.mountsOf(item, body)]);
    if (islands.length < 2) return [];
    const keep = this.mainIsland(machine, body, islands);
    const words = [...body.items].filter((i) => i.def.sticker);
    const out = [];
    for (const island of islands) {
      if (island === keep) continue;
      const joint = broken.find((o) => island.includes(o.joint.a) !== island.includes(o.joint.b));
      const reason = why ?? (joint ? WHY[joint.joint.type] ?? 'broke' : 'broke');
      const say = joint ? sayJoint(island, joint) : `${ids(island).join(', ')} came off`;
      const stuck = words.filter((word) => island.includes(plateOf(word, items)));
      out.push(this.detach(machine, body, [...island, ...stuck], { why: reason, say, cause, p }));
    }
    return out.filter(Boolean);
  }

  // What counts as the machine: the part with the receiver on the frame, what the axle holds on an
  // arm, otherwise the heaviest.
  mainIsland(machine, body, islands) {
    const weight = (list) => list.reduce((s, i) => s + i.mass, 0);
    const heaviest = islands.reduce((a, b) => (weight(b) > weight(a) ? b : a));
    if (body.loose) return heaviest;
    const total = weight(islands.flat());
    if (body === machine.frame) {
      const brain = islands.find((list) => list.some((i) => i.def.kind === 'receiver' && !i.dead));
      return brain && weight(brain) > 0.12 * total ? brain : heaviest;
    }
    const held = body.link?.mounts?.map(([own]) => own) ?? [];
    return islands.find((list) => list.some((i) => held.includes(i))) ?? heaviest;
  }

  /** Makes a set of items a loose body of its own, moving the way it moved on the machine. */
  detach(machine, from, items, { why, say, cause }) {
    if (!items.length) return null;
    if (items.every((i) => i.shredded)) { this.vanish(machine, from, items); return null; }
    const { box } = this;
    machine.build++;
    const spin = this.wholeSpin(machine, from, items);
    const name = `d${++this.count}`;
    const body = box.addBody({ name, side: machine.side });
    Object.assign(body, { machine, loose: true, clear: false, freed: box.time, link: null });
    machine.bodies.push(body);
    this.loose.push(body);

    // Something off a rotor leaves with the rotor's own speed and at its present angle.
    const turn = spin ? quatFromAxis(spin.axis, spin.angle) : null;
    const quat = turn ? quatMul(from.quat, turn) : from.quat;
    const pos = turn ? sub(from.toWorld(spin.at), matVec(quatToMat(quat), spin.at)) : from.pos;
    const ang = spin ? addScaled(from.ang, spin.worldAxis, spin.rate) : from.ang;
    const speedAt = (q) => (spin ? spin.velocityAt(q) : from.velocityAt(q));

    for (const item of items) {
      machine.dropItemColliders(item);
      from.items.delete(item);
      body.items.add(item);
      item.body = body;
      item.fromSpin = !!spin;
    }
    this.moveLinks(machine, from, body, items, spin);
    machine.weigh(body);
    const rot = quatToMat(quat);
    const com = add(pos, matVec(rot, body.comLocal));
    body.place(pos, quat, speedAt(com), ang);
    for (const item of items) {
      if (item.def.sticker || item.link.spin?.body === body) continue;         // still turning on its axle: it has the outline of a rotor
      machine.addItemColliders(item, body, looseBits(machine, false));
    }
    if (body.rotor) {
      body.link.rotor.fast = null;
      machine.setRotorFast(body.link, Math.abs(spin?.rate ?? 0) * body.link.rotor.reach > 4);
    }
    if (from.items.size) machine.weigh(from);
    from.write();
    this.tellOff(machine, body, items, { why, say, cause });
    return body;
  }

  // The virtual spin all of these items sit on, if they sit on nothing else.
  wholeSpin(machine, from, items) {
    const spin = machine.spinOf(items[0], from);
    return spin && items.every((i) => machine.spinOf(i, from) === spin) ? spin : null;
  }

  moveLinks(machine, from, body, items, spin) {
    const gone = new Set(items);
    machine.unpin(gone);
    for (const link of machine.links) {
      if (link.virtual && link.body === from) {
        const all = link.items.filter((i) => !i.def.sticker && (i.body === from || gone.has(i)));          // lettering holds no rotor together
        const moved = all.filter((i) => gone.has(i));
        if (!moved.length) continue;
        if (link.spin === spin) this.freeRotor(machine, link, from, body, moved.length === all.length);
        else if (moved.length === all.length) this.carrySpin(machine, link, from, body);
        else this.lessRotor(machine, link, from);
      } else if (link.body === from && link.rotor) {
        if (link.items.some((i) => gone.has(i))) this.lessRotor(machine, link, from);
      }
      if (!link.virtual && link.joint && link.parentBody === from) {
        // An arm goes with the part its axle sits in.
        const carriers = (link.mounts ?? []).map(([, carrier]) => carrier);
        if (!carriers.length || !carriers.every((c) => gone.has(c))) continue;
        this.box.world.removeImpulseJoint(link.joint, true);
        link.joint = null;
        machine.joinLink(link, body);
        this.setLoose(machine, link);
      }
    }
  }

  // The rotor (or a tooth of it) flies: from here on it is an ordinary body that really turns.
  freeRotor(machine, link, from, body, whole) {
    const { spin } = link;
    if (!whole) { this.lessRotor(machine, link, from); return; }
    for (const c of [...spin.colliders, ...(spin.posed?.colliders ?? [])]) this.box.dropCollider(c);
    from.spins = from.spins.filter((s) => s !== spin);
    link.finalSpin = spin.angle;
    link.spin = null;
    link.virtual = false;
    link.loose = true;
    link.body = body;
    link.parentBody = null;
    body.link = link;
    body.rotor = true;
    link.rotor = { link, at: link.at, axis: link.axis, zones: [], colliders: [], shapes: [], body };
    machine.buildRotor(link.rotor, body);
    this.changeBits(body);
  }

  // Something of a rotor has come off: what is left has another outline and another balance.
  lessRotor(machine, link, body) {
    machine.weigh(body);
    machine.refit(link);
    if (body.loose) this.changeBits(body);
  }

  // A wheel goes with the plate its motor is bolted to, still turning.
  carrySpin(machine, link, from, body) {
    const { spin } = link;
    for (const c of [...spin.colliders, ...(spin.posed?.colliders ?? [])]) this.box.dropCollider(c);
    from.spins = from.spins.filter((s) => s !== spin);
    link.body = body;
    link.loose = true;
    const fresh = new spin.constructor(link, body);
    Object.assign(fresh, { w: spin.w, angle: spin.angle, extra: 0, own: spin.own, worn: spin.worn });
    link.spin = fresh;
    body.spins.push(fresh);
    machine.buildRotor(fresh, body);
    this.changeBits(body);
  }

  setLoose(machine, link) {
    const { body } = link;
    if (body.loose) return;
    Object.assign(body, { loose: true, clear: false, freed: this.box.time });
    this.loose.push(body);
    for (const item of body.items) { item.off = true; this.lose(machine, item, 'broke'); }
    link.loose = false;       // it still swings on its axle
    this.changeBits(body);
    for (const child of machine.links) if (child.parentBody === body && child.joint) this.setLoose(machine, child);
  }

  changeBits(body) {
    const bits = looseBits(body.machine, body.clear);
    this.box.regroup(body, () => bits);
  }

  tellOff(machine, body, items, { why, say, cause }) {
    const pieces = items.filter((i) => i.piece);
    const whole = items.filter((i) => !i.piece && !i.sentOff);
    for (const piece of pieces) {
      const rest = this.restOf(machine, piece);
      this.emit({
        e: 'split', side: machine.side, item: piece.id, body: body.name,
        mesh: this.meshOf(piece), left: rest ? this.meshOf(rest) : null,
      });
      piece.off = true;
      this.hooks.note(machine.side, { what: 'split', item: piece.id, kg: piece.mass, by: cause?.by ?? null });
    }
    if (whole.length) {
      this.emit({ e: 'off', side: machine.side, items: ids(whole), body: body.name, why, say });
    }
    for (const item of whole) {
      item.off = true;
      item.sentOff = true;
      this.lose(machine, item, why, cause);
    }
    const drop = whole.map((i) => i.index);
    if (drop.length) this.power(machine)?.drop?.(drop);
    machine.magnets = machine.magnets.filter((m) => !m.item.off);
  }

  restOf(machine, piece) {
    return machine.items.find((i) => i.id === piece.id && i !== piece && !i.piece && i.solid) ?? null;
  }

  lose(machine, item, why, cause) {
    if (item.lostNoted) return;
    item.lostNoted = true;
    machine.lost.push(item.id);
    this.hooks.note(machine.side, { what: 'off', item: item.id, why, by: cause?.by ?? null, mass: item.mass });
  }

  vanish(machine, from, items) {
    for (const item of items) {
      machine.dropItemColliders(item);
      from.items.delete(item);
      if (item.piece) {
        const rest = this.restOf(machine, item);
        if (rest) this.freshMeshes.set(rest, this.freshMeshes.get(rest) ?? 0);
        item.off = true;
        continue;
      }
      item.off = true;
      this.emit({ e: 'off', side: machine.side, items: [item.id], body: null, why: 'cut', say: `${item.id} was cut to pieces` });
      this.lose(machine, item, 'cut');
      this.power(machine)?.drop?.([item.index]);
    }
    machine.unpin(new Set(items));
    if (!from.items.size) return;
    machine.weigh(from);
    for (const link of new Set(items.map((i) => i.link))) if (link.body === from && (link.spin || link.rotor)) this.lessRotor(machine, link, from);
  }

  // Loose pieces start inside the machine they came from, so they pass through it until they are
  // clear. The smallest are swept up when there are too many.
  tidy() {
    const now = this.box.time;
    for (const body of this.loose) {
      if (body.gone) continue;
      if (!body.clear && now - body.freed > 0.15 && this.isClear(body)) {
        body.clear = true;
        this.changeBits(body);
      }
    }
    this.loose = this.loose.filter((b) => !b.gone);
    const small = this.loose.filter((b) => b.mass < 0.004 * scaleOf(b.machine?.robot.mass).cut && now - b.freed > 4 && !b.spins.length);
    const many = this.loose.length > MOST_LOOSE
      ? [...this.loose].filter((b) => now - b.freed > 1).sort((a, b) => a.mass - b.mass).slice(0, this.loose.length - MOST_LOOSE)
      : [];
    for (const body of new Set([...small, ...many])) this.sweepUp(body);
  }

  isClear(body) {
    const mine = boundsOf(body);
    return body.machine.bodies.every((other) => {
      if (other === body || other.loose) return true;
      const b = boundsOf(other);
      return [0, 1, 2].some((k) => mine.min[k] > b.max[k] || mine.max[k] < b.min[k]);
    });
  }

  sweepUp(body) {
    if (body.link?.joint || body.machine.links.some((l) => l.parentBody === body)) return;
    this.emit({ e: 'gone', body: body.name });
    for (const item of body.items) if (item.ownsSolid) { item.solid.delete(); item.solid = null; item.ownsSolid = false; }
    // Nothing may turn its colliders on again: they go with the body.
    for (const item of body.items) item.colliders = [];
    for (const link of body.machine.links) {
      if (link.body !== body) continue;
      link.rotor = null;
      if (link.spin) Object.assign(link.spin, { zones: [], colliders: [], posed: null });
    }
    body.machine.bodies = body.machine.bodies.filter((b) => b !== body);
    this.box.removeBody(body);
    this.loose = this.loose.filter((b) => b !== body);
  }

  /** 0 whole … 1 nothing left. Weighs what is lost or dead by its mass and its price. */
  hurtOf(machine) {
    const list = machine.items.filter((i) => !i.piece && !i.def.sticker);
    machine.worth ??= {
      mass: list.reduce((s, i) => s + i.def.mass, 0) || 1,
      price: list.reduce((s, i) => s + (i.def.price ?? 0), 0) || 1,
    };
    let sum = 0;
    for (const i of list) {
      const weight = 0.5 * i.def.mass / machine.worth.mass + 0.5 * (i.def.price ?? 0) / machine.worth.price;
      const cut = i.fullVolume ? Math.min(1, 2 * i.cutMm3 / i.fullVolume) : 0;
      const tired = 0.4 * Math.max(i.sore ?? 0, Math.min(1, i.absorbed / Math.max(i.toughLeft ?? i.def.tough ?? 50, 1)));
      sum += weight * (i.off || i.dead ? 1 : Math.max(cut, tired));
    }
    machine.hurt = clamp(sum, 0, 1);
    return machine.hurt;
  }

  free() {
    this.hurt.free();
    for (const machine of this.machines) {
      for (const item of machine.items) if (item.ownsSolid && item.solid) { item.solid.delete(); item.solid = null; }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Tools, in the frame of the item they cut (mm).

/** The tooth nearest to a point on the rotor: the middle of its tip. A turning rotor is met at any angle, its teeth stand at a few. */
// s a pack burns before it is done for. A module out of a car goes one cell after the other, five seconds each (power.js).
const burnsFor = ({ def: { spec } }) => ((spec?.Ah ?? 0) >= 40 ? 5 * spec.cells : 2.5);

function tipAt(link, zone, q) {
  const d = sub(q, link.at);
  const a = Math.atan2(dot(d, zone.e2), dot(d, zone.e1));
  let best = a, least = Infinity;
  for (const { back, front } of zone.phases) {
    const mid = (back + front) / 2;
    const off = Math.abs(Math.atan2(Math.sin(mid - a), Math.cos(mid - a)));
    if (off < least) { least = off; best = mid; }
  }
  const out = add(mul(zone.e1, Math.cos(best)), mul(zone.e2, Math.sin(best)));
  return add(addScaled(link.at, link.axis, dot(d, link.axis)), mul(out, zone.r - 0.3 * zone.toothH));
}

/** The leading corner of the tooth that is nearest to q, `aside` m from it along the axle. */
function cornerAt(link, zone, q, sense, aside) {
  const d = sub(q, link.at), a = Math.atan2(dot(d, zone.e2), dot(d, zone.e1));
  const off = (x) => Math.abs(Math.atan2(Math.sin(x - a), Math.cos(x - a)));
  const { back, front } = zone.phases.reduce((p, k) => (off((k.back + k.front) / 2) < off((p.back + p.front) / 2) ? k : p));
  const edge = sense > 0 ? front : back;
  const along = clamp(dot(d, link.axis) + aside, zone.from, zone.to);
  return add(addScaled(link.at, link.axis, along), mul(add(mul(zone.e1, Math.cos(edge)), mul(zone.e2, Math.sin(edge))), zone.r));
}

/** The slice of a ring a tooth sweeps while it goes through something. */
function sectorTool(zone, frame, item, { from, to, outer, inner: hole }) {
  if (!(outer > hole) || !(to > from)) return null;
  const { Manifold } = geometry.wasm();
  const steps = Math.max(4, Math.min(24, Math.ceil((to - from) / 0.08)));
  const poly = [];
  for (let k = 0; k <= steps; k++) {
    const a = from + (to - from) * k / steps;
    poly.push([outer * 1000 * Math.cos(a), outer * 1000 * Math.sin(a)]);
  }
  for (let k = steps; k >= 0; k--) {
    const a = from + (to - from) * k / steps;
    poly.push([hole * 1000 * Math.cos(a), hole * 1000 * Math.sin(a)]);
  }
  const wide = (zone.to - zone.from) * 1000;
  const flat = Manifold.extrude([poly], wide);
  // e1, e2 follow the way it turns, so the third axis is ± the rotor's.
  const up = mul(frame.axis, frame.sense);
  const base = add(frame.c, mul(frame.axis, frame.sense > 0 ? zone.from : zone.to));
  return moved(flat, item, frame.e1, frame.e2, up, base);
}

// Moves a shape made round the origin to where world axes x, y, z and origin o are for the item.
function moved(shape, item, x, y, z, o) {
  const [a, b, c] = [item.dir(x), item.dir(y), item.dir(z)];
  const t = mul(item.point(o), 1000);
  const out = shape.transform([...a, 0, ...b, 0, ...c, 0, ...t, 1]);
  shape.delete();
  return out;
}

/** A thin sheet square to n through p: cutting with it splits a solid. */
/** What is left of an item (mm²) in the plane through q square to axis k. */
function sectionOf(solid, k, q) {
  const moved = solid.translate(mul(q, -1));
  const turned = k === 2 ? moved : moved.rotate(k === 0 ? [0, 90, 0] : [90, 0, 0]);
  const cut = turned.slice(0);
  const area = cut.area();
  cut.delete();
  if (turned !== moved) turned.delete();
  moved.delete();
  return area;
}

function slab(n, p, thick, size) {
  const { Manifold } = geometry.wasm();
  const x = perpendicular(n), y = cross(n, x);
  const sheet = Manifold.cube([size, size, thick], true);
  const out = sheet.transform([...x, 0, ...y, 0, ...n, 0, ...p, 1]);
  sheet.delete();
  return out;
}

/** Marks triangles that came from a cutting tool: 1 = fresh face. */
function freshFaces(solid, ids_, triangles) {
  const fresh = new Uint8Array(triangles);
  if (!ids_?.size) return fresh;
  const { runIndex, runOriginalID } = solid.getMesh();
  for (let k = 0; k < runOriginalID.length; k++) {
    if (!ids_.has(runOriginalID[k])) continue;
    fresh.fill(1, runIndex[k] / 3, runIndex[k + 1] / 3);
  }
  return fresh;
}

// The lumps that hang on nothing in a part nobody has cut yet: the middles of their boxes.
function crumbsOf(solid) {
  const lumps = solid.decompose(), sized = lumps.map((l) => ({ at: middleOf(l), volume: l.volume() })).sort((a, b) => b.volume - a.volume);
  lumps.forEach((l) => l.delete());
  return sized.slice(1).map((o) => o.at);
}

const middleOf = (solid) => { const { min, max } = solid.boundingBox(); return min.map((x, k) => (x + max[k]) / 2); };
const isCrumb = (item, solid) => !!item.crumbs?.length && item.crumbs.some((at) => distance(at, middleOf(solid)) < 0.5);

function nearestPart(list, p) {
  const { Manifold } = geometry.wasm();
  const dotted = Manifold.sphere(1, 6).translate(p);
  let best = list[0], least = Infinity;
  for (const part of list) {
    const gap = part.solid.minGap(dotted, 60);
    if (gap < least) { least = gap; best = part; }
  }
  dotted.delete();
  return best;
}

function looseBits(machine, clear) {
  const all = 0xffff;
  return groups(GROUP.loose, clear ? all : all & ~machine.robotBit);
}

function boundsOf(body) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const item of body.items) {
    for (const h of item.hulls) {
      const c = body.toWorld(h.centre);
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], c[k] - h.reach);
        max[k] = Math.max(max[k], c[k] + h.reach);
      }
    }
  }
  return { min, max };
}

function sayJoint(island, { joint, load, holds, slid }) {
  const names = ids(island);
  const shown = names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', ');
  if (slid) return `${shown} off: ${SLID[joint.type] ?? 'the seat'} got ${kN(load)}, holds ${kN(holds)} by friction, and nothing stood in the way`;
  const what = joint.type === 'bolts' ? `${boltsLeft(joint)} × ${joint.size ?? 'bolts'}` : joint.type === 'round' ? 'the band' : joint.type;
  return `${shown} off: ${what} got ${kN(load)}, holds ${kN(holds)}`;
}

const SLID = { press: 'the press fit slid out, it', clamp: 'the clamp slid, it', strap: 'it slid out of its straps, they' };

/** An item as fastening.js wants it, with the shape it has by now. */
function asBlock(item) {
  item.crush ??= crushOf(item.def, item.material);
  return { index: item.uid, solid: item.solid, box: item.solid.boundingBox(), crush: item.crush };
}

/** Where a body is now, for turning world points and directions into its frame later on. */
function poseOf({ pos, rot }) {
  return { point: (p) => matTVec(rot, sub(p, pos)), dir: (d) => matTVec(rot, d) };
}

const before = (owner, p) => (owner.spin ? owner.spin.body : owner.body)?.velocityBefore(p) ?? [0, 0, 0];
const ids = (items) => [...new Set(items.map((i) => i.id))];

/** The item a lettering is stuck on: the nearest that moves with it. */
function plateOf(word, items) {
  const off = (i) => Math.min(...i.hulls.map((h) => Math.hypot(...[0, 1, 2].map((k) => Math.max(h.min[k] - word.com[k], word.com[k] - h.max[k], 0)))));
  return items.filter((i) => i.link === word.link && i.hulls.length).sort((a, b) => off(a) - off(b))[0];
}
// How big the patch is on which it came down, as the radius of a disc in m: an edge or a corner has 2 cm.
function patchOf(parts) {
  const spots = parts.map((part) => part.p);
  const span = (k) => Math.max(...spots.map((p) => p[k])) - Math.min(...spots.map((p) => p[k]));
  return Math.max(0.02, Math.sqrt(span(0) * span(1) / Math.PI));
}

const wallOrFloor = (owner) => (owner.surface === 'floor' ? 'floor' : 'wall');
const round = (x, digits = 2) => (Number.isFinite(x) ? Number(x.toFixed(digits)) : 0);
const tidy = (v) => v.map((x) => round(x, 3));

