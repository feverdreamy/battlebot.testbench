// What the robot wears: horns, stickers, lamps, paint (client/fun). Putting it on is the last act of building: when the parts are on, the hands
// spray the paint, stick the pictures on and put one thing after the other in its place. All of it together takes no longer than MOST seconds:
// of many small things some go on together, and quicker. Nobody in the game waits for that. Whoever does not look, a photo, a fight and the
// button "now" have all of it at once.
//   const dressed = new Dressed(bench);  dressed.plan(model);  dressed.step(dt, { seen });  dressed.job() → for client/stage/idle.js, or null
//   dressed.now()  everything at once     dressed.left  is there anything that is not on yet?     dressed.whole(work)  work() with everything on
//   dressed.showing  { at, out, size } in the room: what the hands are putting on, for the camera
// bench: whatever has { seen, group, dress(object), standing.linkNode(link), stage }. A bay of the yard has them too.
import { Box3, Group, Matrix4, Quaternion, Vector3 } from 'three';
import { Shapes } from '../../crew/shapes.js';
import { Dressing } from '../../fun/box.js';
import { cutAhead, dress } from '../../fun/index.js';
import { LOOKS } from '../../../core/fun/list.js';
import { flatOf } from '../../../core/fun/wrap.js';
import { act } from '../../stage/acts.js';

const MOST = 27, QUICKEST = 1.8, MANY = 11;                  // seconds for all of it, how much quicker hands may get for that, and how often they reach for something
const LAST = 38;                                             // seconds after which nobody waits any longer for the rest of it
const AWAY = 2;                                              // seconds without anybody who looks, and it is simply there
const WIDE = 0.30;                                           // m: what belongs together and is wider goes on in two halves
const LONG = { finish: 3.4, print: 4.4, thing: 2.7 };        // seconds one of them takes without any hurry
export const WRAPS = new Set(['chrome-wrap', 'carbon-wrap', 'wood-grain', 'holo-wrap']);          // foil: laid on and smoothed down, not sprayed
// What a look needs to know of the robot: the parts it sits on. Without their own scratches and burns (u): with the light of the room there is no
// room for their pictures on the graphics card (16 to a surface), and at the bench nothing is burnt
const only = (items, node = null) => ({ group: node ?? items[0].node, byId: new Map(items.map((item) => [item.id, { id: item.id, node: node ?? item.node, raw: item.raw, spec: item.spec, frame: item.frame, u: null }])), states: [] });
const painted = (item) => ({ group: item.node, byId: new Map([[item.id, item]]), states: [] });
const breathe = () => new Promise((r) => setTimeout(r, 0));
const v = new Vector3();

// Two looks with the same sign are the same thing in the same place
const signs = new WeakMap();
const signOf = (look) => {
  if (!signs.has(look)) signs.set(look, JSON.stringify([look.id, look.use, look.item, look.items, look.at, look.out, look.up, look.size, look.takes, look.colours, look.path?.long, look.path?.p?.[0], JSON.stringify(look.art ?? '').length]));
  return signs.get(look);
};
const hosts = (look) => (look.lies === 'finish' ? look.items ?? [] : [look.item]);
const sortOf = (look) => (look.lies === 'finish' ? 'finish' : look.lies === 'print' ? 'print' : 'thing');
export const colourOf = (look) => (/^#/.test(look.colours?.[0] ?? '') ? look.colours[0] : '#c9ccd2');
const ORDER = { finish: 0, print: 1, thing: 2 };             // paint first, then what is stuck on it, then what stands up

// ---- in words: "sprays the candy paint on", "puts the glass eyes on"
const nameOf = (look) => {
  const name = String(LOOKS[look.use]?.name ?? look.use).toLowerCase();
  return look.lies === 'finish' && !/paint|flake|rust|wrap|foil|grain/.test(name) ? `${name} paint` : name;
};
const plural = (name) => name.replace(/^(.*?)(?=$|,| (?:on|with|of|in|for|from|that|as|to) )/, (word) => (/(s|x|sh|ch|fur)$/.test(word) ? word : `${word}s`));
export function sayOf({ sort, looks }) {
  const names = [...new Set(looks.map((l) => l.use))].map((use) => { const some = looks.filter((l) => l.use === use); return some.length > 1 && sort === 'thing' ? plural(nameOf(some[0])) : nameOf(some[0]); });
  const verb = { finish: WRAPS.has(looks[0].use) ? 'smooths' : 'sprays', print: 'sticks', thing: 'puts' }[sort];
  return `${verb} the ${names.length > 2 ? `${names[0]} and ${names.length - 1} more things` : names.join(' and the ')} on`;
}

// ---- what goes on together. looks → [{ sort, looks, link, seconds }], in the order in which it is done
// linkOf(item) → the link it is on: a hand cannot hold two things that move against each other
export function groupsOf(looks, linkOf = () => 0, most = MANY) {
  let all = [];
  for (const [, some] of Map.groupBy(looks, (l) => `${ORDER[sortOf(l)]} ${l.of ?? l.id} ${l.lies === 'finish' ? '' : linkOf(l.item)}`)) all.push(...halves(some));
  all = all.map((some) => ({ sort: sortOf(some[0]), looks: some, link: some[0].lies === 'finish' ? null : linkOf(some[0].item) })).sort((a, b) => ORDER[a.sort] - ORDER[b.sort]);
  // too many: the two that are nearest to each other go on together, small ones first
  const middle = (g) => g.looks.reduce((sum, l) => sum.add(v.set(...(l.at ?? [0, 0, 0]))), new Vector3()).divideScalar(g.looks.length);
  while (all.length > most) {
    let best = null;
    for (let i = 0; i < all.length; i++) for (let k = i + 1; k < all.length; k++) {
      const [a, b] = [all[i], all[k]];
      if (a.sort !== b.sort || a.link !== b.link) continue;
      const cost = (a.sort === 'finish' ? 60 : middle(a).distanceTo(middle(b))) + 12 * (a.looks.length + b.looks.length);
      if (!best || cost < best.cost) best = { cost, i, k };
    }
    if (!best) break;
    all[best.i] = { ...all[best.i], looks: [...all[best.i].looks, ...all[best.k].looks] };
    all.splice(best.k, 1);
  }
  return all.map((g) => ({ ...g, seconds: LONG[g.sort] }));
}
// Two eyes are held in two hands. A mane along the whole back is too long for that
function halves(some) {
  if (some.length < 2 || some[0].lies === 'finish') return [some];
  const lo = [0, 1, 2].map((k) => Math.min(...some.map((l) => l.at[k]))), hi = [0, 1, 2].map((k) => Math.max(...some.map((l) => l.at[k]))), wide = hi.map((x, k) => x - lo[k]), way = wide.indexOf(Math.max(...wide));
  if (wide[way] <= WIDE * 1000) return [some];
  const mid = (lo[way] + hi[way]) / 2, [a, b] = [some.filter((l) => l.at[way] < mid), some.filter((l) => l.at[way] >= mid)];
  return a.length && b.length ? [a, b] : [some];
}

export class Dressed {
  constructor(bench) { Object.assign(this, { bench, looks: [], on: new Map(), stand: [], worn: new Map(), unseen: 0, spent: 0, dressing: null, busy: null, showing: null, wet: null }); }

  get any() { return this.looks.length > 0 || this.on.size > 0; }
  get left() { return this.looks.some((look) => !this.on.has(signOf(look))); }

  plan(model) {
    this.looks = model.looks ?? [];
    const now = new Set(this.looks.map(signOf));
    for (const sign of this.on.keys()) if (!now.has(sign)) this.on.delete(sign);          // taken off
    for (const look of this.looks) if (this.on.has(signOf(look))) this.on.set(signOf(look), look);
    if (this.looks.some((look) => look.art)) cutAhead(this.looks, breathe);
  }

  // Is what it sits on where it belongs?
  stands(look) { return hosts(look).every((id) => { const rec = this.bench.seen.of(`item:${id}`); return rec?.piece && rec.thing?.at === 'robot' && rec.still; }); }
  waiting() { return this.looks.filter((look) => !this.on.has(signOf(look)) && this.stands(look)); }
  linkOf(id) { return this.bench.stage.view.items.get(id)?.linkId; }
  put(looks) { for (const look of [looks].flat()) this.on.set(signOf(look), look); }
  now() { this.dry(1); this.busy = null; this.put(this.looks); }

  // ---- something for whoever is at the bench to do

  free() { const { standing, stage } = this.bench; return !(standing.busy || standing.over || stage.shown.open || stage.behind > 0); }
  // It is in its place, but it still moves there: in a moment there is something to do
  get soon() { return this.left && !this.busy && this.looks.some((look) => !this.on.has(signOf(look)) && !this.stands(look) && hosts(look).every((id) => this.bench.seen.of(`item:${id}`)?.thing?.at === 'robot')); }
  // Whoever has begun with it still is at it. Otherwise they are done, or have been called away
  get at() { return Boolean(this.busy) && this.bench.stage.pace.you.job?.wears === this.busy; }
  rest() { this.dry(1); this.busy = null; }
  wants() {
    if (this.busy && !this.at) this.rest();
    if (this.spent > LAST && !this.busy) this.put(this.waiting());
    return !this.busy && this.left && this.free() && this.looks.some((look) => !this.on.has(signOf(look)) && this.stands(look));
  }

  job() {
    if (!this.wants()) return null;
    const all = groupsOf(this.waiting(), (id) => this.linkOf(id)), [group] = all, long = all.reduce((sum, g) => sum + g.seconds, 0);
    const quick = Math.max(1, Math.min(QUICKEST, long / Math.max(5, MOST - this.spent))), does = (stage) => act('near', 2, { way: stage, on: { do: { stage, group, firm: true } }, ids: [], quick });
    return { reason: 'the agent dresses it up', wears: group, acts: group.sort === 'print' ? [does('wear'), does('smooth')] : [does('wear')], say: sayOf(group) };
  }

  // The hands begin with it. look at it: { at, out, size } in the room
  begins(group, showing) {
    Object.assign(this, { busy: group, showing });
    if (group.sort === 'thing' && group.looks.length === 1) this.stand.push(showing);          // the camera sees no longer through it (shots.js)
  }

  // Where parts lie in the room, as one box
  around(ids) {
    const box = new Box3();
    for (const id of ids) { const node = this.bench.seen.of(`item:${id}`)?.node; if (node) box.expandByObject(node); }
    return box;
  }

  // Paint that is only just coming on: k 0..1 of it is there
  dry(k) {
    if (!this.wet) return;
    this.wet.k = k;
    for (const { batches } of this.worn.values()) for (const { built } of batches) for (const coat of built.worn?.coats ?? []) if (this.wet.signs.has(signOf(coat.look.whole ?? coat.look))) coat.mesh.userData.coat.uDone.value = k;
    if (k >= 1) this.wet = null;
  }
  paints(group) { this.wet = { signs: new Set(group.looks.map(signOf)), k: 0 }; this.put(group.looks); }

  // The things by themselves, for hands: { object, at, turn, size, out }, the zero in the middle. null: there is nothing one could hold
  alone({ sort, looks }) {
    const { bench } = this, recs = [...new Set(looks.flatMap(hosts))].map((id) => bench.seen.of(`item:${id}`));
    if (sort === 'finish' || recs.some((rec) => !rec?.piece?.item)) return null;
    const node = new Group(), group = new Group(), object = new Group(), box = new Box3(), size = new Vector3(), mid = new Vector3();
    group.add(node);
    const worn = dress(only(recs.map((rec) => rec.piece.item), node), looks, { scene: new Group() });
    if (box.setFromObject(group).isEmpty()) return null;
    if (sort === 'print') for (const look of looks) { const sheet = this.sheet(look, group); if (sheet) group.add(sheet); }
    box.getCenter(mid); box.getSize(size);
    group.position.copy(mid).negate();
    object.add(group);
    this.adopt(worn);
    const link = bench.standing.linkNode(this.linkOf(looks[0].item)), out = looks.reduce((sum, l) => sum.add(v.set(...(l.out ?? [0, 0, 1]))), new Vector3());
    link.updateWorldMatrix(true, false);
    if (out.lengthSq() < 0.05) out.set(...(looks[0].out ?? [0, 0, 1]));
    return { object, at: link.localToWorld(mid.clone()), turn: link.getWorldQuaternion(new Quaternion()), size: size.toArray().map((x) => Math.max(0.002, x)), out: out.normalize().transformDirection(link.matrixWorld) };
  }

  // The paper a sticker comes on: without it letters would hang in the air. null: it goes round an edge
  sheet(look, group) {
    const { x, y } = flatOf(look), z = v.set(...look.out).clone(), p = new Vector3();
    let low = Infinity, high = -Infinity;
    group.traverse((o) => { const at = o.geometry?.attributes.position; for (let i = 0; i < (at?.count ?? 0); i += 7) { const far = p.fromBufferAttribute(at, i).dot(z); low = Math.min(low, far); high = Math.max(high, far); } });
    if (!(high - low < 0.005)) return null;
    const [w, h] = look.foot.map((s) => s / 1000 + 0.012), paper = new Group(), mesh = new Shapes().block('cream', [0, 0, 0], [w, h, 0.0006], 0.0002).done('paper of a sticker');
    paper.add(mesh);
    paper.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(...x), new Vector3(...y), z));
    paper.position.set(...look.at).multiplyScalar(0.001);
    paper.position.addScaledVector(z, low - paper.position.dot(z) - 0.0006);
    this.bench.dress(paper);
    return paper;
  }

  // The light of the room for what is new. It keeps which of its pieces throw a shadow
  adopt(worn) {
    const { bench } = this, all = [...[...worn.hosts.values()].map((host) => host.node), ...worn.coats.map((coat) => coat.mesh), ...worn.pieces.flatMap((p) => p.extras.map((e) => e.cloth?.mesh).filter(Boolean))], cast = new Map();
    for (const node of all) node.traverse((o) => cast.set(o, o.castShadow));
    for (const node of all) bench.dress(node);
    for (const [o, was] of cast) o.castShadow = was;
  }

  // ---- what it has on. Every part wears its own things, so they come along when it is taken off, and go with it

  step(dt, { seen = true, camera = null } = {}) {
    this.unseen = seen ? 0 : this.unseen + dt;                             // one slow picture is not somebody who looks away
    if (!this.any && !this.worn.size) return;
    if (this.busy) this.spent += dt;
    if (this.busy && (!seen || !this.at)) this.rest();
    if (!this.busy && this.showing && (this.after = (this.after ?? 0) + dt) > 0.7) this.showing = null; else if (this.busy) this.after = 0;
    if (this.unseen > AWAY) this.put(this.waiting());
    if (!this.left) { this.spent = 0; if (!this.showing) this.stand = []; }
    this.wear();
    if (seen && this.dressing) this.dressing.update(dt, camera, { machines: this.built().map((built) => ({ built })) });
  }

  built() { return [...this.worn.values()].flatMap(({ batches }) => batches.map((b) => b.built)); }

  // all: not one part in one picture, but everything now
  wear(all = false) {
    const want = new Map();
    for (const [sign, look] of this.on) for (const id of hosts(look)) {
      const piece = this.bench.seen.of(`item:${id}`)?.piece;
      if (!piece) continue;
      if (!want.has(id)) want.set(id, { piece, looks: new Map() });
      want.get(id).looks.set(sign, look.lies === 'finish' ? { ...look, items: [id], whole: look } : look);
    }
    for (const [id, one] of this.worn) if (want.get(id)?.piece !== one.piece) { one.batches.forEach(strip); this.worn.delete(id); }
    for (const [id, { piece, looks }] of want) {
      const one = this.worn.get(id) ?? { piece, batches: [] }, gone = one.batches.filter((b) => b.signs.some((sign) => !looks.has(sign)));
      // what was put on together with something that is taken off is put on anew
      gone.forEach(strip);
      one.batches = one.batches.filter((b) => !gone.includes(b));
      const has = new Set(one.batches.flatMap((b) => b.signs)), fresh = [...looks].filter(([sign]) => !has.has(sign));
      if (fresh.length) this.sew(piece.item, fresh, one);
      this.worn.set(id, one);
      if ((gone.length || fresh.length) && !all) break;
    }
  }

  // What is on already stays as it is: only what is new is made
  sew(item, fresh, { batches }) {
    this.dressing ??= new Dressing(this.bench.group, { real: 0, round: 0 });
    for (const [make, some] of [[painted, fresh.filter(([, l]) => l.lies === 'finish')], [(x) => only([x]), fresh.filter(([, l]) => l.lies !== 'finish')]]) {
      if (!some.length) continue;
      const built = make(item), first = batches.reduce((n, b) => n + b.signs.length, 0), worn = this.dressing.wear(built, { looks: some.map(([, l]) => l) }, { first });
      if (!worn) continue;
      this.adopt(worn);
      if (this.wet) for (const coat of worn.coats) if (this.wet.signs.has(signOf(coat.look.whole))) coat.mesh.userData.coat.uDone.value = this.wet.k;
      batches.push({ signs: some.map(([sign]) => sign), built });
    }
  }

  // A photo shows the machine as its agent has designed it, whatever the hands have still to do. Whoever watches them sees nothing of that
  whole(work) {
    if (!this.left && !this.wet) { this.wear(true); return work(); }
    const { on, wet } = this, k = wet?.k;
    this.on = new Map(on); this.dry(1); this.put(this.looks); this.wear(true);
    try { return work(); } finally { this.on = on; if (wet) { this.wet = wet; this.dry(k); } this.wear(true); }
  }

  dispose() { this.dressing?.dispose(); this.worn.clear(); }
}

const strip = ({ built }) => { built.worn?.dispose(); built.worn = null; };
