// What was to be seen of the fights that are over, for agents that meet the same machine again: who won and how, what broke,
// what hit whom, how fast things were. All of it is read off the tape, which holds what the audience saw and nothing else:
// no drawing, no parts list, no program of anybody.
//   data/past/<fight>.json   { facts, designs, frames }. Designs and frames are only there to draw pictures from.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { listed, readJson, writeJson } from './util.js';

const KEPT = 400;              // fights; of older ones only the result is left
const ROTOR = 20;              // mm. What turns and is smaller than this is a shaft or a pulley inside
const WORTH = 5;               // J. Less than that is only touching

// ---- reading a tape

const floats = (text) => { const bytes = Buffer.from(text ?? '', 'base64'); return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)); };

// How far the things on a link, and on what hangs on it, reach from its axis, in mm
function reach(robot, index) {
  const { at, axis } = robot.links[index];
  const on = (i) => i === index || (i > 0 && on(robot.links[i].parent));
  let most = 0;
  for (const item of robot.items) {
    if (!on(item.link)) continue;
    const v = floats(item.mesh?.v);
    for (let i = 0; i + 2 < v.length; i += 3) {
      const d = [v[i] - at[0], v[i + 1] - at[1], v[i + 2] - at[2]];
      const along = d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2];
      most = Math.max(most, d[0] ** 2 + d[1] ** 2 + d[2] ** 2 - along ** 2);
    }
  }
  return Math.sqrt(Math.max(0, most));
}

// Angle between two orientations that are 7 numbers into the pose
const turnedBy = (p, a, b) => 2 * Math.acos(Math.min(1, Math.abs(p[a + 3] * p[b + 3] + p[a + 4] * p[b + 4] + p[a + 5] * p[b + 5] + p[a + 6] * p[b + 6])));

// machines: () => those of the bout while it is on. A rotor with something loose on it is a body of its own, and the tape has no
// speed for those
export class Spectator {
  constructor(machines = () => []) {
    this.machines = machines;
    this.sides = [0, 1].map(() => ({ blows: new Map(), landed: new Map(), hardest: null, lost: [], fires: [], dead: [], drives: [], wires: 0, flips: 0, fastest: {} }));
    this.moving = new Map();   // '1:rotor' → { side, link, reach, spin, items }: what is worth a speed
    this.result = null;
  }

  hear(line) {
    if (line.k === 'head') this.names(line);
    if (line.k === 'chunk') this.watch(line);
    if (line.k === 'end') Object.assign(this, { t: line.t, result: line.result });
  }

  names({ robots, seconds }) {
    this.seconds = seconds;
    robots.slice(0, 2).forEach((robot, side) => robot.links.forEach((link, i) => {
      if (link.wheel || !['spin', 'hinge'].includes(link.type)) return;
      const far = reach(robot, i);
      if (far < ROTOR) return;
      const parent = robot.links[link.parent], spin = link.type === 'spin';
      if (parent?.type === 'spin') return;           // a flail: what counts is the rotor it hangs on
      this.moving.set(`${side}:${link.id}`, { side, link: link.id, far, spin, base: `${side}:${parent?.id}`, items: new Set(robot.items.filter((item) => item.link === i).map((item) => item.id)) });
    }));
  }

  watch(chunk) {
    for (const event of chunk.events) this.happened(event);
    const width = chunk.spins.length, turning = floats(chunk.spin);
    chunk.spins.forEach((name, i) => {
      const it = this.moving.get(name);
      if (!it?.spin) return;
      let most = 0;
      for (let f = 0; f < chunk.n; f++) most = Math.max(most, Math.abs(turning[(f * width + i) * 2 + 1]));
      this.faster(it, most);
    });
    this.swings(chunk);
    this.machines().forEach((machine, side) => machine.links.forEach((link) => {
      const it = this.moving.get(`${side}:${link.id}`);
      if (it?.spin && !chunk.spins.includes(`${side}:${link.id}`)) this.faster(it, Math.abs(machine.w[link.index]));
    }));
  }

  // An arm on a hinge: how fast it turns against what it hangs on, from one picture to the next
  swings({ bodies, pose, n }) {
    let p = null;
    bodies.forEach((name, i) => {
      const it = this.moving.get(name), base = it ? bodies.indexOf(it.base) : -1;
      if (!it || it.spin || base < 0) return;
      p ??= floats(pose);
      const step = bodies.length * 7;
      for (let f = 1; f < n; f++) {
        const [now, was] = [f, f - 1].map((k) => k * step);
        const own = Math.abs(turnedBy(p, now + i * 7, was + i * 7) - turnedBy(p, now + base * 7, was + base * 7));
        this.faster(it, own * 60);
      }
    });
  }

  faster(it, w) {
    const best = this.sides[it.side].fastest, kind = it.spin ? 'spin' : 'swing', tip = (w * it.far) / 1000;
    if (tip > (best[kind]?.tip ?? 1)) best[kind] = { link: it.link, tip, rpm: (w * 30) / Math.PI };
  }

  happened(e) {
    const side = this.sides[e.side], t = e.t;
    if (e.e === 'hit') return this.blow(e);
    if (!side) return undefined;
    if (e.e === 'off') {
      side.lost.push(...e.items.map((item) => [item, t]));
      for (const [name, it] of this.moving) if (it.side === e.side && e.items.some((item) => it.items.has(item))) this.moving.delete(name);      // it flies about by itself now
    }
    if (e.e === 'fire') side.fires.push([e.item, t]);
    if (e.e === 'dead') side.dead.push([e.item, t]);
    if (e.e === 'drive') side.drives.push([e.id, e.why, t]);
    if (e.e === 'wire') side.wires++;
    if (e.e === 'flip') side.flips++;
    return undefined;
  }

  blow({ by, on, item, with: tool, J, t }) {
    const side = this.sides[by];
    if (!side || on === by || !this.sides[on] || J < WORTH) return;
    const count = (map, name) => { const had = map.get(name) ?? [0, 0, 0]; map.set(name, [had[0] + 1, had[1] + J, Math.max(had[2], J)]); };
    count(side.blows, tool ?? 'body');
    count(side.landed, item);
    if (J > (side.hardest?.J ?? 0)) side.hardest = { J: Math.round(J), item, with: tool ?? null, t };
  }

  // null when the tape has no end
  facts() {
    const { result } = this;
    if (!result) return null;
    const most = (map) => [...map].sort((a, b) => b[1][1] - a[1][1]).slice(0, 5).map(([name, [n, J, top]]) => [name, n, Math.round(J), Math.round(top)]);
    return {
      v: 1, t: result.t ?? this.t, seconds: this.seconds, how: result.how, winner: result.winner ?? null, points: result.score?.map((s) => s.total) ?? null,
      sides: this.sides.map(({ blows, landed, ...rest }, i) => ({ ...rest, blows: most(blows), landed: most(landed), J: result.stats?.[i]?.dealtJ ?? 0, hits: result.stats?.[i]?.hits ?? 0, speed: result.stats?.[i]?.topSpeed ?? null })),
    };
  }
}

// ---- keeping it

export class Past {
  constructor(folder, tapes) {
    this.folder = folder;
    this.tapes = tapes;
    this.known = new Map();    // fight → its facts
    fs.mkdirSync(folder, { recursive: true });
  }

  file(id) {
    return path.join(this.folder, `${String(id).replace(/[^\w-]/g, '')}.json`);
  }

  keep(id, { facts, designs = null, frames = null }) {
    if (!facts) return;
    writeJson(this.file(id), { facts, designs, frames });
    this.known.set(id, facts);
    const files = fs.readdirSync(this.folder).filter((name) => name.endsWith('.json')).sort();       // the names begin with the time
    for (const name of files.slice(0, -KEPT)) fs.rmSync(path.join(this.folder, name), { force: true });
  }

  // Fights from before this was written down are read from their tapes, once
  async facts(id) {
    if (this.known.has(id)) return this.known.get(id);
    const facts = readJson(this.file(id))?.facts ?? await this.fromTape(id).catch(() => null);
    if (facts && !fs.existsSync(this.file(id))) this.keep(id, { facts });
    this.known.set(id, facts);
    return facts;
  }

  async fromTape(id) {
    const file = this.tapes.file(id);
    if (!fs.existsSync(file)) return null;
    const seen = new Spectator();
    for await (const line of readline.createInterface({ input: fs.createReadStream(file).pipe(zlib.createGunzip()) })) if (line) seen.hear(JSON.parse(line));
    return seen.facts();
  }

  // What pictures of that fight can be drawn from, or null
  scene(id) {
    const { designs, frames } = readJson(this.file(id)) ?? {};
    return designs && frames?.length ? { designs, frames } : null;
  }
}

// ---- in words

const whole = (n) => Math.round(n).toLocaleString('en-US');
const at = (t) => `${Math.round(t)} s`;
export const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n) => String(n).padStart(2, '0');
export const day = (ms) => { const d = new Date(ms); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const when = (ms) => { const d = new Date(ms); return `${day(ms)} ${two(d.getHours())}:${two(d.getMinutes())}`; };

const RESULT = ['lost', 'drew', 'won'];
const outcome = (winner, side) => (winner === null || winner === undefined ? 1 : winner === side ? 2 : 0);

function ending(fight, side, facts) {
  const points = facts?.points && /judges|points/.test(fight.how) ? `, ${facts.points[side]} to ${facts.points[1 - side]}` : '';
  const how = /judges|points/.test(fight.how) ? ` on points${points}` : fight.how ? ` by ${fight.how}` : '';
  return `${RESULT[outcome(fight.winner, side)]}${how}${Number.isFinite(fight.t) ? `, after ${at(fight.t)}` : ''}`;
}

// What happened to one machine. mine: with what stopped working inside it, which only its own builder is told
function harm(side, mine) {
  const fires = side.fires.filter(([item], i, all) => all.findIndex(([other]) => other === item) === i);
  const lost = [...new Map(side.lost.map((one) => [one[0], one])).values()];
  const dead = side.dead.filter(([item]) => !fires.some(([burning]) => burning === item) && !lost.some(([gone]) => gone === item));
  const out = [
    ...fires.map(([item, t]) => `${item} on fire at ${at(t)}`),
    lost.length && `lost ${listed(lost.map(([item, t]) => `${item} (${at(t)})`), 5)}`,
    mine && dead.length && `${listed(dead.map(([item, t]) => `${item} (${at(t)})`), 4)} stopped working`,
    mine && side.wires && `${side.wires} wire${side.wires > 1 ? 's' : ''} cut or burnt`,
    side.drives.length && listed([...new Map(side.drives.map(([id, why, t]) => [id, `${id}: ${why} (${at(t)})`])).values()], 3),
    side.flips && `turned over ${times(side.flips)}`,
  ].filter(Boolean);
  return out.length ? out.join('; ') : 'nothing broke';
}

// What did the work, without what only brushed against something
const blows = (side) => side.blows.filter(([, , J], i) => i < 3 && J > 0.05 * side.blows[0][2]).map(([tool, n, J, top]) => `${tool} ${times(n)}, ${whole(J)} J${n > 1 ? `, the hardest ${whole(top)} J` : ''}`).join('; ');
const places = (side) => listed(side.landed.slice(0, 4).map(([item, n]) => `${item} (${n})`));

function speeds(list, name) {
  const best = (pick, value) => list.map(pick).filter(Boolean).sort((a, b) => value(b) - value(a))[0];
  const drove = Math.max(0, ...list.map((side) => side.speed ?? 0)), spin = best((side) => side.fastest.spin, (x) => x.tip), swing = best((side) => side.fastest.swing, (x) => x.tip);
  return [
    `${name} drove at up to ${drove.toFixed(1)} m/s`,
    spin && `${spin.link} turned at up to ${whole(Math.round(spin.rpm / 50) * 50)} rpm, ${Math.round(spin.tip)} m/s at the tip`,
    swing?.tip >= 3 && `${swing.link} swung at up to ${Math.round(swing.tip)} m/s at the tip`,
  ].filter(Boolean).join(', ');
}

const EARLIER = 3;             // fights before the last one that get a line of their own

// All fights of one builder's machines (mine: a Set of robot ids) against another's, about ten lines. fights: records of the
// store, the newest first
export async function records(past, fights, mine, them) {
  const all = await Promise.all(fights.map(async (fight) => ({ fight, side: mine.has(fight.a) ? 0 : 1, facts: await past.facts(fight.id) })));
  const tally = [2, 0, 1].map((r) => all.filter(({ fight, side }) => outcome(fight.winner, side) === r).length);
  const [last, ...before] = all, { fight, side, facts } = last, me = fight.names[side], it = fight.names[1 - side];
  const names = new Set(all.map(({ fight: f, side: s }) => `${f.names[s]} against ${f.names[1 - s]}`)).size > 1;
  const out = [
    all.length === 1 ? `THE RECORDS: you have fought ${them} once, and ${RESULT[outcome(fight.winner, side)]}.`
      : `THE RECORDS: you have fought ${them} ${times(all.length)}, won ${tally[0]}, lost ${tally[1]}${tally[2] ? `, drawn ${tally[2]}` : ''}.`,
    `The last time, ${when(fight.when)}, ${me} ${ending(fight, side, facts)}.`,
  ];
  if (facts) {
    const [own, foe] = [facts.sides[side], facts.sides[1 - side]], known = all.filter((x) => x.facts);
    out.push(
      `  Damage to you: ${harm(own, true)}.`, `  Damage to it: ${harm(foe, false)}.`,
      foe.blows.length ? `  It hit you with ${blows(foe)}. Where: ${places(foe)}.` : '  It never landed a hit worth counting.',
      own.blows.length ? `  You hit it with ${blows(own)}. Where: ${places(own)}.` : '  You never landed a hit worth counting.',
      ...(own.missed ?? []).map((line) => `  ${line}`),
      `Speeds seen${known.length > 1 ? ' in all of them' : ''}: ${speeds(known.map((x) => x.facts.sides[1 - x.side]), 'it')}. ${speeds(known.map((x) => x.facts.sides[x.side]), 'You')}.`,
    );
  } else out.push('  There is no tape of it any more, so nothing more is known.');
  for (const { fight: f, side: s, facts: seen } of before.slice(0, EARLIER)) {
    const what = seen ? ` You: ${harm(seen.sides[s], false)}. It: ${harm(seen.sides[1 - s], false)}.` : '';
    out.push(`Before that, ${when(f.when)}${names ? `, ${f.names[s]} against ${f.names[1 - s]}` : ''}: ${ending(f, s, seen)}.${what}`);
  }
  if (before.length > EARLIER) out.push(`And ${before.length - EARLIER} older one${before.length - EARLIER > 1 ? 's' : ''}.`);
  return out.join('\n');
}
