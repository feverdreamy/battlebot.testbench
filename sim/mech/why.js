// Why a mech went down, out of what it could measure itself in the second before: its currents, its joints, its own speed. Nobody guesses here. What the
// builder reads, what the pilot reads and what is said at the ring is this one sentence, and it names no fault of the build that was not measured.
// A drive at its limit is no fault of the build by itself: whoever balances badly asks too much of the best knee. So the judge of the mechanics is asked as
// well (robot.can, see learn.js): only what he says this build cannot do is put down to the build, with his numbers.
//
//   const box = new Recorder(mech)       mech: any balance (index.js with ground.js, oil.js)
//   box.note(dt)                         with every thought, as long as it is up
//   box.because() → { whose: 'build' | 'close' | 'program' | 'blow' | 'recoil' | 'ours', text }        when it lies
//   record(mech, dt), fell(mech, word)      both of them for a balance: fell() leaves mech.why = { t, whose, text } and says the sentence once

import { GRAVITY } from '../world.js';
import { n2 } from './controls/words.js';

const { abs, max, hypot, atan2, sqrt, cos, sin, PI } = Math;
const LONG = 1.2;                                   // s a cause may lie back: that long falls the tallest of them
const SLOW = 0.05;                                  // m/s: slower than that nobody pushes, he is in the way
const SIDE = ['front', 'left', 'back', 'right'];

export class Recorder {
  constructor(mech) { Object.assign(this, { mech, over: new Map(), sent: new Map(), quick: new Map(), trail: [], blow: null, lost: null, held: null, build: null, up: 0, pushes: [] }); }

  /** N s, world, that somebody has pressed against it with in one step of the engine, and his speed. No blow: it is a sum over the time the two stand against each other (LONG) */
  push(p, v = [0, 0]) {
    const now = this.mech.time, last = this.pushes.at(-1), J = p[0] * v[0] + p[1] * v[1];
    if (last && now - last.t < 0.05) { last.x += p[0]; last.y += p[1]; last.J += J; return; }
    this.pushes.push({ t: now, x: p[0], y: p[1], J, com: [this.mech.model.com[0], this.mech.model.com[1]], hull: this.hull() });
    while (now - this.pushes[0].t > LONG) this.pushes.shift();
  }
  hull() { const { mech } = this; return mech.under?.rules ? mech.under.hull : mech.legs?.length && mech.outline ? mech.outline(mech.legs) : null; }

  note(dt) {
    const { mech } = this, { model } = mech, now = mech.time, v = [...model.vel];
    if ((this.up += dt) > 0.4) mech.stood = true;
    // a drive at the end of what it gives, in a leg
    const legs = mech.legs ?? [];
    if (mech.effort && mech.hi) for (const leg of legs) for (const i of leg.chain) {
      const x = mech.effort[i - 1], most = x > 0 ? mech.hi[i - 1] : -mech.lo[i - 1], full = most > 1e-2 && abs(x) > 0.97 * most && !mech.feet?.get(leg.name)?.swing, o = this.over.get(i) ?? { s: 0, Nm: 0, t: -9 };
      o.s = full ? o.s + dt : max(0, o.s - 3 * dt); if (full) { o.Nm = most; o.t = now; } this.over.set(i, o);
    }
    // a blow: its speed changes by more than the floor can do in that time, which pushes sideways no harder than it grips what it carries. A foot that comes
    // down hard is no blow. m/s
    const back = this.trail.length ? this.trail[0] : null;
    if (back && now - back.t > 0.012) {
      const d = [v[0] - back.v[0], v[1] - back.v[1]], jump = hypot(...d), floor = 1.2 * (GRAVITY * (now - back.t) + abs(v[2] - back.v[2]));
      if (jump > floor + 0.06 && (!this.blow || now - this.blow.last > LONG || jump > this.blow.jump)) this.blow = { t: now, last: now, jump, ...this.struck(d, jump, back) };
    }
    for (const h of mech.hands ?? []) if (sent(mech, h) > 0.5) this.sent.set(h.name, now);
    this.trail.push({ t: now, v, hands: (mech.hands ?? []).filter((h) => now - (this.sent.get(h.name) ?? -9) < 0.6).map((h) => {
      // how fast it came: the hand itself stops within a few steps, and its arm hands the blow on to the trunk for a while after that
      const vel = h.now && model.links[h.piece] ? model.links[h.piece].body.velocityAt(h.now) : null, was = this.quick.get(h.name);
      if (vel && !(was && now - was.t < 0.1 && hypot(...was.vel) > hypot(...vel))) this.quick.set(h.name, { t: now, vel });
      return { name: h.name, vel: this.quick.get(h.name)?.vel ?? null };
    }) });
    while (this.trail.length > 2 && now - this.trail[1].t > 0.016) this.trail.shift();
    // a joint above all of its legs is a waist: a program that turns it holds no leg
    const want = mech.want ?? {}, own = new Set(legs.flatMap((l) => l.chain.filter((i) => legs.length < 2 || !legs.every((x) => x.chain.includes(i))).map((i) => model.links[i]?.link.id)));
    const id = Object.keys(want.motors ?? {}).find((k) => own.has(k)) ?? Object.keys(want.joints ?? {}).find((k) => own.has(k));
    this.doing = mech.gait || want.go ? (abs(want.go?.w ?? 0) > 0.1 && hypot(...(want.go?.v ?? [0, 0])) < 0.02 ? 'turn' : 'move') : want.yaw !== undefined && abs(want.yaw - (mech.yaw ?? want.yaw)) > 0.2 ? 'turn' : 'stand';
    // struck and still stepping to get its balance back: the blow is not over yet
    if (this.blow && now - this.blow.last < 0.3 && now - this.blow.t < 3 && this.doing === 'stand' && mech.mode !== 'stand') this.blow.last = now;
    if (want.limp) this.held = { t: now, id: null }; else if (id) this.held = { t: now, id };
    if (this.build !== null && this.build !== model.links.length) this.lost = { t: now };
    this.build = model.links.length;
  }

  /** Which way it was thrown, how far that carries its weight, and how far its feet reach there. */
  struck(d, jump, back) {
    const { mech } = this, w = sqrt(GRAVITY / max(0.05, mech.model.com[2])), way = atan2(d[1], d[0]);
    const room = roomTo(this.hull(), [mech.model.com[0], mech.model.com[1]], way);
    // from where: opposite to the way it goes, seen from its own front. A hand of its own that was quick and is thrown back is no blow of theirs
    const seen = way + PI - (mech.yaw ?? 0), from = SIDE[((Math.round(seen / (PI / 2)) % 4) + 4) % 4];
    const own = back.hands.filter((h) => h.vel).map((h) => ({ ...h, s: hypot(...h.vel), flat: hypot(h.vel[0], h.vel[1]) })).filter((h) => h.s > 1.5 && (h.flat < 0.5 * h.s || (h.vel[0] * d[0] + h.vel[1] * d[1]) < -0.4 * h.flat * jump)).sort((a, b) => b.s - a.s)[0]?.name ?? null;
    return { Ns: jump * mech.model.mass, from, shift: jump / w, room, own };
  }

  /** They stood against each other, and what came of it in that time throws the weight past the feet it had when that began, as a blow would. */
  pushed() {
    const { mech } = this, now = mech.time, list = this.pushes.filter((p) => now - p.t < LONG);
    if (!list.length) return null;
    const x = list.reduce((s, p) => s + p.x, 0), y = list.reduce((s, p) => s + p.y, 0), Ns = hypot(x, y), way = atan2(y, x), room = roomTo(list[0].hull, list[0].com, way), shift = Ns / mech.model.mass / sqrt(GRAVITY / max(0.05, mech.model.com[2]));
    if (room === null || shift < 0.6 * room) return null;
    const seen = way + PI - (mech.yaw ?? 0), from = SIDE[((Math.round(seen / (PI / 2)) % 4) + 4) % 4], far = `${n2(Ns)} N s from the ${from} within ${n2(max(0.05, now - list[0].t))} s throw its weight ${n2(1000 * shift)} mm that way, and it stood ${n2(1000 * room)} mm inside its feet`;
    // whoever moves the way he presses does the pushing. Against one that stands still it has trodden by itself, and its feet are the business of its balance
    const his = list.reduce((s, p) => s + p.J, 0) / Ns > SLOW;
    return his ? { whose: 'blow', text: `the other one pushed it over: ${far}` } : { whose: 'ours', text: `it trod against the other one, who did not push, and fell over him: ${far}. Its balance let it, which is a fault of the game and not of the build` };
  }

  because() {
    const { mech, blow, lost, held } = this, now = mech.time, soon = (x, s = LONG) => x && now - x.t < s, links = mech.model.links, name = (i) => links[i]?.link.id;
    if (mech.dim && mech.dimUp > 0.8) { const s = mech.said.findLast((x) => /power any more/.test(x.text)); return { whose: 'build', text: s?.text ?? 'none of its drives has power any more' }; }
    if (mech.runs === false) return { whose: 'build', text: 'its engine had stopped, so there was no pressure in its legs' };
    if (soon(held) && held.id === null) return { whose: 'program', text: 'its program let every joint go loose' };
    const dead = (mech.legs ?? []).flatMap((l) => l.chain).find((i) => mech.motors?.[i - 1] && mech.motors[i - 1].ok === false);
    if (soon(lost, 2)) return { whose: 'build', text: 'a part of it that it stood on or moved had just come off' };
    if (dead !== undefined) return { whose: 'build', text: `the drive of ${name(dead)} is dead` };
    // whole, but its lead is cut: no current, or no word from the receiver
    const mute = (mech.legs ?? []).flatMap((l) => l.chain).find((i) => { const s = mech.motors?.[i - 1]; return s?.ok && (!s.radio || s.volts < 0.5 * s.rated); });
    if (mute !== undefined) return { whose: 'build', text: `the drive of ${name(mute)} does not answer any more: ${mech.power?.whyNot?.(mech.motors[mute - 1]) ?? 'its lead is cut'}` };
    if (blow && now - blow.last < LONG && (blow.room === null || blow.shift > 0.6 * blow.room)) {
      const far = `${n2(blow.Ns)} N s from the ${blow.from} throw its weight ${n2(1000 * blow.shift)} mm that way${blow.room === null ? '' : `, and it stood ${n2(1000 * blow.room)} mm inside its feet`}`;
      return blow.own ? { whose: 'recoil', text: `its own blow with ${blow.own} came back at it: ${far}` } : { whose: 'blow', text: `it was struck: ${far}` };
    }
    const pushed = this.pushed();
    if (pushed) return pushed;
    const weak = [...this.over].filter(([, o]) => o.s > 0.12 && now - o.t < 0.5).sort((a, b) => b[1].s - a[1].s)[0];
    const at = weak ? `${name(weak[0])} gave all it has, ${n2(weak[1].Nm)} N m, for ${n2(weak[1].s)} s, and that did not hold it up` : null, can = mech.machine.robot.can;
    const doing = this.doing, words = [can?.stand, doing === 'stand' ? null : can?.[doing]].filter(Boolean), no = words.find((w) => w.verdict === 'cannot' && !w.open), near = words.find((w) => w.verdict === 'borderline'), what = { stand: 'stand', move: 'walk', turn: 'turn' }[doing];
    if (no) return { whose: 'build', text: `${at ? `${at}. ` : ''}By its mechanics it cannot ${no === can.stand ? 'stand' : what}: ${low(no.say)}` };
    if (soon(held)) return { whose: 'program', text: `its program held ${held.id} by hand, a joint it stands on` };
    if (near) return { whose: 'close', text: `${at ? `${at}. ` : ''}It is a near thing with this build: ${low(near.say)}` };
    if (at) return can ? { whose: 'ours', text: `${at}. By its mechanics this build can do that, so its balance asked too much of it: a fault of the game and not of the build` } : { whose: 'drive', text: at };
    return { whose: 'ours', text: 'nothing was broken, no drive was at its end and nobody struck it: its balance lost it, which is a fault of the game and not of the build' };
  }
}

/** m from the weight to the edge of what it stands on, that way. null: it stands on nothing that has one. */
function roomTo(hull, c, way) {
  if (!(hull?.length > 2)) return null;
  let room = Infinity;
  hull.forEach((p, k) => { const q = hull[(k + 1) % hull.length], n = [q[1] - p[1], p[0] - q[0]], l = hypot(...n) || 1, out = (n[0] * cos(way) + n[1] * sin(way)) / l; if (out > 1e-3) room = Math.min(room, ((p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1]) / l / out); });
  return Number.isFinite(room) ? max(0, room) : null;
}

/** m/s with which the program sends a hand somewhere. An arm that swings along or catches the body strikes nobody. */
const sent = ({ want, model }, h) => max(hypot(...(want?.hands?.[h.name]?.vel ?? [0])), ...h.chain.map((i) => { const id = model.links[i]?.link.id; return max(0.3 * abs(want?.joints?.[id]?.w ?? 0), abs(want?.motors?.[id] ?? 0)); }));

/** A sentence of the judge inside another one. */
const low = (s) => `${/^(It|The|Its|On|With|No)\b/.test(s) ? s[0].toLowerCase() + s.slice(1) : s}`.replace(/\.$/, '');

export function record(mech, dt) {
  if (mech.mode === 'fall' || mech.mode === 'down' || mech.mode === 'rise') return;
  if (mech.fallen) { if (mech.up < 0.6) return; mech.fallen = false; }
  (mech.recorder ??= new Recorder(mech)).note(dt);
}
/** For one that is limp or has no power: no balance looks after it any more, and it goes down all the same. */
export function drop(mech, dt) { mech.tilted = mech.up < 0.35 ? (mech.tilted ?? 0) + dt : 0; if (mech.tilted > 0.12 && !mech.fallen) fell(mech); }
export function fell(mech, word = 'fell') {
  const box = mech.recorder;
  mech.recorder = null; mech.fallen = true;
  // it never stood: whoever is laid on the floor did not fall
  if (!box || (box.up < 0.4 && !mech.stood)) { mech.why = { t: mech.time, whose: 'laid', text: 'it was lying when it began' }; mech.say(mech.why.text); return; }
  mech.why = { t: mech.time, ...box.because() };
  mech.say(`${word}: ${mech.why.text}`);
}
