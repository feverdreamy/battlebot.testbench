// What is kept on disk: robots, standings, the list of fights, and the options.
//   data/robots/<id>.json    every robot that was entered
//   data/scrapped/           robots somebody scrapped, in case it was a mistake
//   data/standings.json      wins, losses, draws and Elo by robot id
//   data/fights.json         one line per fight that has been seen; the tapes are in data/fights
//   data/benches/<key>.json  what an agent has on its bench, so that it can come back
//   data/weights.json        what the house robots and the saved ones weigh and cost, by design and version of core/
import fs from 'node:fs';
import path from 'node:path';
import { digest, readJson, slug, word, writeJson } from './util.js';

const START_ELO = 1000;
const STEP = 32; // the most one fight can move an Elo rating
const BENCH_DAYS = 14;

export class Store {
  constructor({ data, house }) {
    this.data = data;
    this.houseFolder = house;
    this.robots = new Map(); // id → record with its design
    this.old = new Set();    // ids of those read from disk: what they weigh and cost is what the workshop of that day said
    this.standings = readJson(this.file('standings.json'), {});
    this.fights = readJson(this.file('fights.json'), []);
    for (const folder of ['robots', 'fights', 'pictures', 'benches']) fs.mkdirSync(this.file(folder), { recursive: true });
    this.readRobots();
  }

  file(...parts) {
    return path.join(this.data, ...parts);
  }

  readRobots() {
    for (const name of listFiles(this.file('robots'))) {
      const record = readJson(this.file('robots', name));
      if (!record?.design) continue;
      this.robots.set(record.id, record);
      this.old.add(record.id);
    }
    this.readHouse();
  }

  // The house robots come with the app. They are plain design documents.
  readHouse() {
    const found = new Set();
    for (const name of listFiles(this.houseFolder)) {
      const design = readJson(path.join(this.houseFolder, name));
      if (!design?.items) continue;
      const id = `house-${slug(name.replace(/\.json$/, ''))}`;
      const text = JSON.stringify(design);
      found.add(id);
      if (this.robots.get(id)?.text === text) continue;
      this.robots.set(id, {
        id, text, design, name: design.name, by: 'the house', model: null, class: design.class, colour: design.paint?.base ?? null,
        mass: null, price: null, made: 0, rev: 1, house: true,
      });
    }
    for (const [id, record] of this.robots) if (record.house && !found.has(id)) this.robots.delete(id);
  }

  // ---- weights. House robots come without, and what a saved one was given may be from an older workshop: the list would say 13.51 kg and its own
  // page 13.50. Their files stay as they are. version: see versionOf()

  // Who has to be weighed, those of the house first: the first visitor finds one of them on the bench
  unweighed() {
    const all = [...this.robots.values()];
    return [...all.filter((r) => r.house && r.mass === null), ...all.filter((r) => this.old.has(r.id))];
  }

  weigh(robot, { mass, price, size }) {
    Object.assign(robot, { mass, price, size: size ?? robot.size ?? null });
    this.old.delete(robot.id);
  }

  weighed(design, version) {
    this.weights ??= readJson(this.file('weights.json'), {});
    return this.weights.version === version ? this.weights[digest(JSON.stringify(design))] ?? null : null;
  }

  keepWeight({ design, mass, price, size }, version) {
    if (this.weights?.version !== version) this.weights = { version };
    this.weights[digest(JSON.stringify(design))] = { mass, price, size };
    writeJson(this.file('weights.json'), this.weights);
  }

  // ---- robots

  robot(id) {
    return this.robots.get(id) ?? null;
  }

  // Enters a robot, or a new version of one that is already there
  enter({ id, design, facts, by, model, colour }) {
    const old = id ? this.robots.get(id) : null;
    const record = {
      id: old?.id ?? `${slug(design.name)}-${word(4)}`, name: design.name, by, model, class: design.class, colour,
      mass: facts.mass, price: facts.price, size: facts.size ?? null, made: Date.now(), first: old?.first ?? Date.now(), rev: (old?.rev ?? 0) + 1, design,
    };
    this.robots.set(record.id, record);
    this.old.delete(record.id);
    writeJson(this.file('robots', `${record.id}.json`), record);
    return record;
  }

  /** What a mech has learned at the bench belongs to its design from now on. It stays the same version of it. */
  learned(record, ways) {
    if (this.robots.get(record.id) !== record || !record.design.mech) return;
    record.design = { ...record.design, mech: { ...record.design.mech, ways } };
    if (!record.house) writeJson(this.file('robots', `${record.id}.json`), record);
  }

  scrap(id) {
    const record = this.robots.get(id);
    if (!record) throw new Error('That robot is not here any more.');
    if (record.house) throw new Error(`${record.name} belongs to the house and stays.`);
    this.robots.delete(id);
    const from = this.file('robots', `${id}.json`);
    fs.mkdirSync(this.file('scrapped'), { recursive: true });
    if (fs.existsSync(from)) fs.renameSync(from, this.file('scrapped', `${id}.json`));
    return record;
  }

  standing(id) {
    return this.standings[id] ?? { wins: 0, losses: 0, draws: 0, elo: START_ELO };
  }

  // `suits`: who fits the place, the weight and the kind of the match that is set (partners.js). The page offers nobody else
  listed(suits = () => true) {
    return [...this.robots.values()].map((r) => ({
      id: r.id, name: r.name, by: r.by, model: r.model, class: r.class, mass: r.mass, price: r.price, size: r.size ?? null, colour: r.colour, about: r.design.about ?? '',
      house: !!r.house, suits: suits(r), mech: !!r.design.mech, made: r.made, rev: r.rev, ...this.standing(r.id),
    })).sort((a, b) => b.elo - a.elo || b.made - a.made);
  }

  // ---- fights

  // Called once the audience has seen how it ended
  record(fight, winner) {
    const [a, b] = [fight.a, fight.b].map((id) => ({ ...this.standing(id) }));
    if (fight.a !== fight.b && fight.how !== 'no contest') {
      const expected = 1 / (1 + 10 ** ((b.elo - a.elo) / 400));
      const score = winner === 0 ? 1 : winner === 1 ? 0 : 0.5;
      const move = Math.round(STEP * (score - expected));
      a.elo += move;
      b.elo -= move;
      if (winner === 0) { a.wins++; b.losses++; } else if (winner === 1) { b.wins++; a.losses++; } else { a.draws++; b.draws++; }
      this.standings[fight.a] = a;
      this.standings[fight.b] = b;
      writeJson(this.file('standings.json'), this.standings);
    }
    this.fights.unshift(fight);
    writeJson(this.file('fights.json'), this.fights);
  }

  // What the two said after it
  said(id, after) {
    const fight = this.fights.find((f) => f.id === id);
    if (!fight) return;
    fight.words = { before: [], ...fight.words, after };
    writeJson(this.file('fights.json'), this.fights);
  }

  // ---- benches of agents, so that nothing is lost when a connection or the app itself goes away

  keepBench(key, bench) {
    writeJson(this.file('benches', `${key}.json`), { ...bench, at: Date.now() });
  }

  bench(key) {
    return /^[a-z0-9]{8,40}$/.test(key ?? '') ? readJson(this.file('benches', `${key}.json`)) : null;
  }

  dropBench(key) {
    fs.rmSync(this.file('benches', `${key}.json`), { force: true });
  }

  // Benches with their keys, for whoever wants to know who has been here
  benches() {
    return listFiles(this.file('benches')).map((name) => ({ key: name.replace(/\.json$/, ''), ...readJson(this.file('benches', name)) }));
  }

  // kept(key): the bench of somebody who has a notebook stays as long as that does
  sweepBenches(kept = () => false) {
    for (const name of listFiles(this.file('benches'))) {
      if (kept(name.replace(/\.json$/, ''))) continue;
      const file = this.file('benches', name);
      if (Date.now() - fs.statSync(file).mtimeMs > BENCH_DAYS * 86400e3) fs.rmSync(file, { force: true });
    }
  }

  // ---- options

  options(defaults) {
    return { ...defaults, ...readJson(this.file('options.json'), {}) };
  }

  keepOptions(options) {
    writeJson(this.file('options.json'), options);
  }
}

function listFiles(folder) {
  try {
    return fs.readdirSync(folder).filter((name) => name.endsWith('.json') && !name.startsWith('_'));
  } catch {
    return [];
  }
}
