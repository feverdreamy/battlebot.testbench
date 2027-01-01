/*
 * What bought parts of the yard have to be bolted to, and whether they are. The hoses, fuel, water and the starter are core/plumbing.js.
 *
 *   fitted(robot) → [{ level: 'stop' | 'remark', where, ids, say }]
 *
 * Reads a compiled robot: items with toWorld, dirWorld, component.mounts, link, joints. Costs nothing for a robot without yard parts.
 */
import { KEYS } from './adapters.js';

const NEAR = 4;                            // mm two faces may be apart and still be bolted together
const FAR = 160;                           // from here on nobody meant them for each other
const BIG = 250;                           // kg from where on a machine needs its lamp
// Faces that do nothing when they are empty: what for, in the words an agent reads
const NEEDS = {
  gearbox: [['bell', 'nothing turns it: its bell has to sit on an engine']],
  halfshaft: [['box', 'its inner end hangs free: it goes into the gearbox'], ['hub', 'its outer end hangs free: it goes into a wheel hub']],
  clutch: [['wheel', 'it has to be screwed to a crankshaft']],
  exhaust: [['flange', 'it has to be screwed to the exhaust port of an engine']],
  starter: [['face', 'it has to be screwed to the bell of an engine, where its pinion reaches the flywheel']],
  pump: [['shaft', 'nothing turns its shaft']],
};
const sub = (a, b) => a.map((x, i) => x - b[i]);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const long = (a) => Math.sqrt(dot(a, a));
const mm = (x) => (x < 10 ? x.toFixed(1) : Math.round(x));

const facesOf = (robot) => robot.items.flatMap((item) => (item.component?.mounts ?? []).map((m) => ({ ...m, item, p: item.toWorld(m.at), n: item.dirWorld(m.dir) })));
const works = (a, b) => a.key === b.key && !(a.type === b.type && ['shaft', 'bore'].includes(a.type));
const saidOf = (key) => KEYS[key]?.say ?? key;

export function fitted(robot) {
  const faces = facesOf(robot);
  const out = []; const say = (level, where, ids, text) => { if (!out.some((o) => o.say === text)) out.push({ level, where, ids, say: text }); };
  const mass = robot.mass ?? robot.items.reduce((s, i) => s + (i.mass ?? 0), 0);
  if (!faces.length && !(mass > BIG)) return out;
  const partner = (f) => {
    let best = null;
    for (const g of faces) {
      if (g.item === f.item || ['plate', 'cut-end'].includes(g.key) || dot(f.n, g.n) > -0.97) continue;
      const d = sub(g.p, f.p); const along = Math.abs(dot(d, f.n)); const beside = Math.sqrt(Math.max(0, dot(d, d) - along * along));
      const gap = long(d); const into = (f.type === 'shaft' ? -1 : 1) * dot(d, f.n) * -1;
      if (gap < FAR && (!best || gap < best.gap)) best = { face: g, gap, along, beside, into };
    }
    return best;
  };
  // A shaft reaches into its bore: its end lies behind the mouth, how far does not matter
  const sits = (f, q) => q && works(f, q.face) && q.beside < 3 && (['shaft', 'bore'].includes(f.type) ? q.into > -28 : q.along < NEAR);
  for (const f of faces) {
    const own = KEYS[f.key]?.kind; const need = NEEDS[f.item.spec.group ?? f.item.kind]?.find(([id]) => id === f.id);
    if (!['flange', 'shaft'].includes(own) && !need) continue;
    const q = partner(f); if (sits(f, q)) continue;
    const id = `${f.item.id}.${f.id}`;
    if (q && q.gap < NEAR * 2 && q.beside < NEAR && KEYS[q.face.key]?.kind && !works(f, q.face)) {
      say('stop', f.item.id, [f.item.id, q.face.item.id].sort(), `${[id, `${q.face.item.id}.${q.face.id}`].sort().join(' and ')} do not fit: ${saidOf(f.key < q.face.key ? f.key : q.face.key)} against ${saidOf(f.key < q.face.key ? q.face.key : f.key)}. {make: 'adapter', a: '${f.key}', b: '${q.face.key}'} goes between.`);
      continue;
    }
    if (!need) continue;
    // Held by a part of one's own is as good: a turned sleeve or a plate that is fixed to it
    if (f.item.spec.group === 'pump' && (robot.drives ?? []).some((d) => d.toItem === f.item.index && d.works !== false)) continue;       // over gears, a belt or a coupling
    const own1 = robot.items.find((i) => i.isPart && !i.sticker && i.box && f.p.every((v, k) => v > i.box.min[k] - 1.5 && v < i.box.max[k] + 1.5) && (f.item.joints ?? []).some((j) => j.a === i || j.b === i || j.other === i));
    if (own1) continue;
    const near = q && works(f, q.face) ? ` ${q.face.item.id}.${q.face.id} is ${mm(q.gap)} mm away${q.beside > 3 ? `, ${mm(q.beside)} mm beside it` : ''}.` : ` catalogue {fits: '${f.item.use}.${f.id}'} says what goes there.`;
    say('stop', f.item.id, [f.item.id], `${id}: ${need[1]}.${near}`);
  }
  // A wheel with a bolt circle on a hub with another one
  for (const f of faces.filter((x) => /^hub-/.test(x.key) && x.item.kind === 'wheel')) {
    const hub = robot.items.find((i) => i !== f.item && i.kind === 'hub' && i.link === f.item.link && i.spec.pcd && !(i.component?.mounts ?? []).some((m) => m.key === f.key) && long(sub(i.middle, f.item.middle)) < 200);
    if (hub) say('stop', f.item.id, [f.item.id, hub.id], `${f.item.id} is a ${saidOf(f.key)}, and ${hub.id} has ${hub.spec.holes} holes on ${hub.spec.pcd} mm. catalogue {fits: '${f.item.use}.${f.id}'} says which hub goes with it.`);
  }
  if (mass > BIG && !robot.items.some((i) => i.spec.group === 'beacon')) say('stop', 'design', [], `Over ${BIG} kg a turning lamp has to be on the machine, in sight and wired: lamp-beacon, $15.`);
  return out;
}
