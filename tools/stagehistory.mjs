// How a finished machine could have come about: histories for test/stage.mjs and tools/stagefilm.mjs.
//   compiledHistory   real ones: a design document grows piece by piece and every stage of it is compiled (slow, everything is true)
//   part, bursts      quick ones, out of the finished model: pieces, bolts and wires that are not there yet are left out
import { handwork } from '../server/handwork.js';
import { onBench } from '../server/onbench.js';

const ownerOf = (port) => String(port ?? '').split('.')[0];
const base64 = (typed) => Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength).toString('base64');
const byId = (value) => (Array.isArray(value) ? Object.fromEntries(value.map((v) => [v.id, v])) : value ?? {});

// A generator of numbers from 0 to 1 that always gives the same ones for the same seed
export function dice(seed = 1) {
  let a = seed * 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// What GET /bench/<agent> gives for a design (server/worker.js, `model`)
export function benchModel(core, design) {
  const robot = core.compile(design), used = new Set((design.items ?? []).map((i) => i.use)), loose = [];
  for (const [id, spec] of Object.entries(design.parts ?? {})) {
    if (used.has(id)) continue;
    const made = core.fabricate({ ...spec, id, materials: design.materials, parts: design.parts, paint: design.paint });
    if (made.ok) loose.push({ id, material: made.material ?? spec.material, look: made.look ?? null, colour: made.colour ?? null, tints: made.tints ?? null, finish: spec.finish ?? null, process: spec.steps?.length ? 'hand' : made.process, mass: made.mass, size: made.size, mesh: { v: base64(made.mesh.v), i: base64(made.mesh.i) } });
  }
  return JSON.parse(JSON.stringify({ ...core.model(robot), ...onBench(robot, design), loose }));
}

// A design with only these pieces, and only what they allow
export function designWith(design, ids, { parts = null, wires = Infinity } = {}) {
  const items = design.items.filter((i) => ids.has(i.id)).map((i) => {
    if (!i.fix) return i;
    const fix = [i.fix].flat().map((f) => (f?.to ? { ...f, to: [f.to].flat().filter((id) => ids.has(id)) } : f)).filter((f) => !f?.to || f.to.length);
    return { ...i, fix: fix.length ? (Array.isArray(i.fix) ? fix : fix[0]) : undefined };
  });
  const have = (id) => !id || ids.has(id), links = new Set(['frame', ...items.map((i) => i.link ?? 'frame')]), all = byId(design.links);
  for (const id of links) if (all[id]?.on) links.add(all[id].on);
  const only = (value, keep) => (Array.isArray(value) ? value.filter((v) => keep(v)) : Object.fromEntries(Object.entries(value ?? {}).filter(([id, v]) => keep({ id, ...v }))));
  const out = {
    ...design, items, links: only(design.links, (l) => links.has(l.id)),
    drives: only(design.drives, (d) => have(ownerOf(d.driver)) && have(ownerOf(d.driven)) && [d.from, d.to].every((x) => have(x) || links.has(x))),
    wires: only(design.wires, (w) => ids.has(ownerOf(w.from)) && ids.has(ownerOf(w.to))), pins: only(design.pins, (p) => links.has(p.a) && links.has(p.b)),
  };
  if (Array.isArray(out.wires)) out.wires = out.wires.slice(0, wires);
  if (parts) out.parts = Object.fromEntries(Object.entries(design.parts).filter(([id]) => parts.has(id) || items.some((i) => i.use === id)));
  return out;
}

// → [{ change, design }]: parts are made in small groups, fitted in groups, and wired at the end, as agents do it
export function steps(design, random = dice(1), { most = 9 } = {}) {
  const out = [], ids = new Set(), parts = new Set(), queue = [...design.items], some = (n) => 1 + Math.floor(random() * n);
  const own = Object.keys(design.parts ?? {});
  while (queue.length) {
    const group = queue.splice(0, some(most)), make = [...new Set(group.map((i) => i.use))].filter((u) => own.includes(u) && !parts.has(u));
    const byHand = make.filter((p) => design.parts[p].steps?.length), rest = make.filter((p) => !byHand.includes(p));
    if (rest.length && random() < 0.75) {
      rest.forEach((p) => parts.add(p));
      out.push({ change: { kind: 'part', ids: rest, say: `made ${rest.join(', ')}` }, design: designWith(design, ids, { parts, wires: 0 }) });
    }
    // a part worked on by hand comes one step at a time
    for (const id of byHand) {
      parts.add(id);
      const { steps: all } = design.parts[id];
      all.forEach((step, n) => {
        const now = designWith(design, ids, { parts, wires: 0 });
        now.parts = { ...now.parts, [id]: { ...now.parts[id], steps: all.slice(0, n + 1) } };
        out.push({ change: { kind: 'part', ids: [id], say: `${step.do} on ${id}`, step: { ...handwork(step), n: n + 1, of: all.length } }, design: now });
      });
    }
    group.forEach((i) => { ids.add(i.id); parts.add(i.use); });
    out.push({ change: { kind: 'item', ids: group.map((i) => i.id), say: `fitted ${group.map((i) => i.id).join(', ')}` }, design: designWith(design, ids, { parts, wires: 0 }) });
  }
  const wires = Object.values(design.wires ?? {}).length;
  for (let n = 0; n < wires;) {
    n = Math.min(wires, n + some(8));
    out.push({ change: { kind: 'wire', ids: [], say: 'ran wires' }, design: designWith(design, ids, { wires: n }) });
  }
  return out;
}

export function compiledHistory(core, design, random, options) {
  return steps(design, random, options).map(({ change, design: d }) => ({ change, model: benchModel(core, d) }));
}

// ---- out of a finished model

// The model with only these pieces; the rest of their use has been made and lies on the bench if `lying` says so
export function part(model, ids, { wires = true, lying = new Set() } = {}) {
  const items = model.items.filter((i) => ids.has(i.id)), at = new Map(), bolts = [], joints = [];
  model.items.forEach((i) => at.set(i.id, i));
  for (const j of model.joints) {
    if (!ids.has(j.a) || (j.b && !ids.has(j.b))) continue;
    joints.push(j.bolts ? { ...j, bolts: [bolts.length, j.bolts[1]] } : j);
    if (j.bolts) bolts.push(...model.bolts.slice(j.bolts[0], j.bolts[0] + j.bolts[1]));
  }
  const links = new Set(items.map((i) => i.link)), of = (k) => links.has(k) || model.links[k]?.type === 'frame';
  const loose = [...lying].filter((use) => !items.some((i) => i.use === use)).map((use) => ({ ...model.items.find((i) => i.use === use), id: use }));
  return {
    ...model, items, joints, bolts, loose, loops: (model.loops ?? []).filter((l) => ids.has(l.driver) && ids.has(l.driven)), pins: (model.pins ?? []).filter((p) => of(p.a) && of(p.b)),
    ropes: (model.ropes ?? []).filter((r) => r.on.every((x) => items.some((i) => model.links[i.link].id === x))), remarks: (model.remarks ?? []).filter((r) => r.ids.every((id) => ids.has(id))),
    drives: (model.drives ?? []).filter((d) => [d.from, d.to].every((id) => !at.has(id) || ids.has(id))),
    wires: wires === false ? [] : (model.wires ?? []).filter((w) => ids.has(ownerOf(w.from)) && ids.has(ownerOf(w.to))).slice(0, wires === true ? undefined : wires),
  };
}

// → [{ change, model }] in the order of the items, in groups
export function bursts(model, random = dice(1), { most = 9, making = 0.5 } = {}) {
  const out = [], ids = new Set(), lying = new Set(), queue = [...model.items], some = (n) => 1 + Math.floor(random() * n);
  while (queue.length) {
    const group = queue.splice(0, some(most)), make = [...new Set(group.map((i) => i.use))].filter((use) => model.made[use] && !lying.has(use) && !model.items.some((i) => ids.has(i.id) && i.use === use));
    if (make.length && random() < making) {
      make.forEach((use) => lying.add(use));
      out.push({ change: { kind: 'part', ids: make }, model: part(model, ids, { wires: false, lying }) });
    }
    group.forEach((i) => ids.add(i.id));
    out.push({ change: { kind: 'item', ids: group.map((i) => i.id) }, model: part(model, ids, { wires: false, lying }) });
  }
  const wires = (model.wires ?? []).length;
  for (let n = 0; n < wires;) { n = Math.min(wires, n + some(8)); out.push({ change: { kind: 'wire', ids: [] }, model: part(model, ids, { wires: n }) }); }
  return out;
}

// The same machine with some pieces pushed by so many mm
export function moved(model, ids, by) {
  const push = (p) => p.map((v, i) => v + by[i]);
  const items = model.items.map((i) => {
    if (!ids.has(i.id)) return i;
    const v = new Float32Array(Uint8Array.from(Buffer.from(i.mesh.v, 'base64')).buffer);
    for (let k = 0; k < v.length; k++) v[k] += by[k % 3];
    return { ...i, mesh: { ...i.mesh, v: base64(v) } };
  });
  const both = (j) => ids.has(j.a) && (!j.b || ids.has(j.b)), bolts = [...model.bolts];
  const joints = model.joints.map((j) => {
    if (!both(j)) return j;
    if (j.bolts) for (let k = j.bolts[0]; k < j.bolts[0] + j.bolts[1]; k++) bolts[k] = { ...bolts[k], at: push(bolts[k].at) };
    return { ...j, at: j.at && push(j.at), ...(j.path ? { path: j.path.map(push) } : {}) };
  });
  return { ...model, items, bolts, joints };
}

// ---- a day at the bench

const pick = (list, random) => list[Math.floor(random() * list.length)];

// A history with everything an agent can come up with: pieces taken off again, moved, painted, everything thrown away, another machine
export function wild(models, seed, times = 5) {
  const random = dice(seed), names = Object.keys(models), name = pick(names, random), hist = bursts(models[name], random, { most: pick([3, 9, 20, 200], random) });
  for (let k = 0; k < times; k++) {
    const at = Math.floor(random() * hist.length), base = hist[at].model, ids = base.items.map((i) => i.id), share = pick([0.05, 0.2, 0.6], random), some = new Set(ids.filter(() => random() < share)), what = random();
    if (ids.length < 3 || !some.size) continue;
    let model;
    if (what < 0.35) model = part(base, new Set(ids.filter((i) => !some.has(i))));
    else if (what < 0.65) model = moved(base, some, pick([[4, 0, 0], [0, 12, 0], [0, 0, 30], [-60, 0, 0]], random));
    else if (what < 0.8) model = { ...base, items: base.items.map((i) => (some.has(i.id) ? { ...i, colour: '#123456', tints: null } : i)) };
    else if (what < 0.9) model = part(base, new Set());
    else model = models[pick(names, random)];
    hist.splice(at + 1, 0, { change: { kind: what < 0.35 ? 'remove' : what < 0.65 ? 'move' : what < 0.8 ? 'paint' : 'all', ids: [...some] }, model });
  }
  return { name, hist, pause: pick([1, 4, 12, 40], random), random };
}

// Plays a history to a stage. each(stage) is called after every step and ends it all by returning true. → { most: seconds behind at most, done }
export function play(stage, hist, { pause = 15, random = dice(1), each = () => false, steps: lengths = [0.1], tests = 0, until = 6000 } = {}) {
  let next = 0, i = 0, most = 0;
  while (stage.pace.now < until) {
    if (i < hist.length && stage.pace.now >= next) {
      const h = hist[i++];
      stage.change(h.model, h.change);
      next = stage.pace.now + pause * (0.3 + 1.4 * random());
      if (random() < tests) stage.testing({ what: 'drive' });
    }
    stage.step(pick(lengths, random));
    if (stage.shown.robot === 'bench') most = Math.max(most, stage.behind);
    if (stage.shown.robot === 'pen' && random() < 0.02) stage.tested({ ok: random() < 0.7 });
    if (each(stage, i)) return { most, done: false };
    if (i >= hist.length && stage.settled && !stage.scenes.length) return { most, done: true };
  }
  return { most, done: false };
}
