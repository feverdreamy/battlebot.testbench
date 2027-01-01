// A test, played from its film. Every pose, every current and every speed in here comes from the simulation the result is from; nothing is
// worked out again and nothing is made up. The robot is drawn as it was in that test.
//
//   const r = new Replay(film)            film: data.film(id), also while it is still being made
//   r.long                                seconds that are there                    r.ends  where one try ends and the next begins
//   r.value(kind, t, link)                'rpm' (of a link), 'amps', 'speed' (m/s), 'lean' (degrees from upright)
//   r.curve(kind, link)                   { points: [[s, value], …], top }          made again when more has come
//   r.pose(app, fig, t)                   puts the drawing `fig` where the robot was       r.at(t)  { x, y } where it stood, for the floor
//   r.gauge(t)                            volts, amps and, per motor, [amps, temperature 0..1, ok]
import { Matrix4, Quaternion, Vector3 } from 'three';

const V = Vector3, Q = Quaternion, out = new Float64Array(7), more = new Float64Array(7);
const UP = new V(0, 0, 1), ONE = new V(1, 1, 1);

export class Replay {
  constructor(film, { held = false } = {}) { Object.assign(this, { film, held, made: new Map(), rest: new Map() }); }       // held: on a stand, off the ground
  get scenes() { return this.film.scenes; }
  get robot() { return this.scenes[0]?.robots?.[0] ?? null; }
  get frame() { return `0:${this.robot?.links?.[0]?.id ?? 'frame'}`; }
  get long() { return this.scenes.reduce((s, x) => s + x.tape.until, 0); }
  get ends() { const e = []; let s = 0; for (const x of this.scenes.slice(0, -1)) e.push((s += x.tape.until)); return e; }

  // which try, and the seconds within it
  when(t) {
    let left = Math.max(0, t);
    for (const [k, s] of this.scenes.entries()) { if (left <= s.tape.until || k === this.scenes.length - 1) return { k, tape: s.tape, s: Math.min(left, Math.max(0, s.tape.until - 1e-3)) }; left -= s.tape.until; }
    return null;
  }
  gauge(t) { const w = this.when(t); return w?.tape.gauge(w.s)?.[0] ?? null; }
  at(t) { const w = this.when(t); return w && w.tape.pose(this.frame, w.s, out) ? { x: out[0], y: out[1], z: out[2], k: w.k } : null; }

  value(kind, t, link = null) {
    if (kind === 'amps') return this.gauge(t)?.amps ?? 0;
    if (kind === 'rpm') return Math.abs(this.gauge(t)?.rpm?.[link] ?? 0);
    const w = this.when(t);
    if (!w || !w.tape.pose(this.frame, w.s, out)) return 0;
    if (kind === 'lean') return (UP.clone().applyQuaternion(new Q(out[3], out[4], out[5], out[6])).angleTo(UP) * 180) / Math.PI;
    const a = Math.max(0, w.s - 0.1), b = Math.min(w.tape.until, a + 0.2);
    if (b - a < 0.05 || !w.tape.pose(this.frame, a, out) || !w.tape.pose(this.frame, b, more)) return 0;
    return Math.hypot(more[0] - out[0], more[1] - out[1]) / (b - a);
  }
  curve(kind, link = null) {
    const { long } = this, key = `${kind}|${link}`, had = this.made.get(key);
    if (had && had.long === long) return had;
    const n = Math.min(360, Math.max(2, Math.round(long * 10))), points = Array.from({ length: n + 1 }, (_, i) => { const s = (long * i) / n; return [s, this.value(kind, s, link)]; });
    const c = { long, points, top: Math.max(1e-6, ...points.map((p) => p[1])) };
    this.made.set(key, c);
    return c;
  }

  // The drawing as the robot was at this moment. Where it drives to is left out: it stays in the middle of the sheet, and the floor goes by
  pose(app, fig, t) {
    const w = this.when(t), m = fig.machine, links = m.model.links ?? [];
    if (!w || !w.tape.pose(this.frame, w.s, out)) return;
    const { tape, s } = w, mid = m.middle.clone().multiplyScalar(0.001), q = new Q(out[3], out[4], out[5], out[6]), at = { x: out[0], y: out[1], z: out[2], k: w.k };
    const centre = mid.clone().applyQuaternion(q);
    at.pose = fig.pose = new Matrix4().makeTranslation(mid.x - centre.x, mid.y - centre.y, at.z - this.low(w.k)).multiply(new Matrix4().makeRotationFromQuaternion(q));
    // Every link hangs on the one before it: the bucket on the stick, the stick on the boom. What the film has no place for turns on its parent
    const stands = [new Matrix4()], d = m.drawing, on = (m.on ??= new Map());
    links.forEach((l, k) => {
      if (!k) return;
      const name = `0:${l.id}`, p = new V(), r = new Q(), up = stands[l.parent] ?? stands[0];
      if (!on.has(k)) on.set(k, m.model.items.filter((i) => i.link === k).map((i) => i.id));
      if (tape.within(name, this.frame, s, p, r)) stands[k] = new Matrix4().compose(p.multiplyScalar(1000), r, ONE);
      else {
        const turn = tape.turn(name, s)?.[0] ?? 0, c = new V(...(l.at ?? [0, 0, 0])), about = new Q().setFromAxisAngle(new V(...(l.axis ?? [0, 0, 1])).normalize(), turn);
        stands[k] = up.clone().multiply(new Matrix4().compose(c.clone().sub(c.clone().applyQuaternion(about)), about, ONE));
      }
      stands[k].decompose(p, r, new V());
      d.place(on.get(k), r, p);
    });
    d.write();
    return at;
  }
  low(k) {
    if (!this.held) return 0;
    if (!this.rest.has(k)) { if (!this.scenes[k].tape.pose(this.frame, 0, more)) return 0; this.rest.set(k, more[2]); }
    return this.rest.get(k);
  }
}

// What a result says at first sight, in words anybody knows: { big: [value, unit], facts: [[name, value]], curve: [kind, link, unit], links }
const n0 = (x) => Math.round(x).toLocaleString('en-US'), n1 = (x) => (Number.isFinite(x) ? (Math.abs(x) >= 100 ? n0(x) : String(Math.round(x * 10) / 10)) : null);
const has = (x) => Number.isFinite(x);
const HOW = { bite: 'a clean bite', skid: 'it slid along', slam: 'a blunt blow', pierce: 'a point went in', crush: 'a squeeze' };
export function resultOf(t, model) {
  const n = t.numbers ?? {}, label = (id) => { const l = model?.links?.find((x) => x.id === id); return (l?.label ?? id).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()); };
  if (t.what === 'weapon') {
    const [link, w] = Object.entries(n).find(([, x]) => x && typeof x === 'object') ?? [], all = Object.entries(n).filter(([, x]) => x && typeof x === 'object');
    if (!w) return { curve: ['amps', null, 'A'] };
    if (has(w.rpm)) return {
      big: [n0(w.rpm), 'rpm'], links: all.map(([id]) => id), curve: ['rpm', link, 'rpm'], own: w.curve,
      facts: [has(w.secondsTo90) && ['90 % of it after', `${n1(w.secondsTo90)} s`], has(w.tipSpeed) && ['Speed at the edge', `${n1(w.tipSpeed)} m/s`], has(w.energyJ) && ['Holds', `${n0(w.energyJ)} J`], has(w.peakAmps) && ['Most current', `${n0(w.peakAmps)} A`],
        has(w.lowVolts) && ['Battery down to', `${n1(w.lowVolts)} V`], has(w.motorTemp) && ['Motor afterwards', `${n0(w.motorTemp)} °C`], ...all.slice(1).map(([id, x]) => has(x.rpm) && [label(id), `${n0(x.rpm)} rpm`])],
    };
    return { big: has(w.tipSpeed) ? [n1(w.tipSpeed), 'm/s'] : null, links: [link], curve: ['amps', null, 'A'], facts: [has(w.seconds) && ['One stroke takes', `${n1(w.seconds * 1000)} ms`], has(w.energyJ) && ['Holds', `${n0(w.energyJ)} J`], has(w.peakAmps) && ['Most current', `${n0(w.peakAmps)} A`]] };
  }
  if (t.what === 'power') {
    const all = n.together ?? {}, name = (id) => (model?.wires?.find((w) => w.id === id)?.label ?? id).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
    return { big: has(all.peakAmps) ? [n0(all.peakAmps), 'A'] : has(n.packVolts) ? [n1(n.packVolts), 'V'] : null, about: has(all.peakAmps) ? 'out of the battery with everything at full power' : null, peak: all.peakAmps, curve: ['amps', null, 'A'], links: Object.keys(n.links ?? {}),
      facts: [has(n.packVolts) && ['Battery', `${n1(n.packVolts)} V`], has(all.lowVolts) && ['Under full load', `${n1(all.lowVolts)} V`], ...(all.wires ?? []).slice(0, 3).map((w) => [`Wire: ${name(w.id)}`, `${n0(w.amps)} A, ${n0(w.temp)} °C`])] };
  }
  if (t.what === 'drive') return { big: has(n.topSpeed) ? [n1(n.topSpeed), 'm/s'] : null, peak: n.topSpeed, curve: ['speed', null, 'm/s'],
    facts: [has(n.secondsTo1m) && ['The first metre in', `${n1(n.secondsTo1m)} s`], has(n.secondsTo90) && ['Nearly full speed after', `${n1(n.secondsTo90)} s`], Math.abs(n.drift) > 12 && ['Pulls to one side', `${n0(Math.abs(n.drift))}° to the ${n.drift > 0 ? 'left' : 'right'}`], has(n.stops) && ['Stops within', `${n1(n.stops)} m`], has(n.turnRate) && ['Turns on the spot', `${n0(n.turnRate)}° in a second`], has(n.amps) && ['Current', `${n1(n.amps)} A`]] };
  if (t.what === 'flip') { const yes = (x) => (x ? 'gets up' : 'stays down'); return { big: n.rights && has(n.seconds) ? [n1(n.seconds), 's'] : n.drivesInverted ? ['ALSO UPSIDE DOWN', ''] : ['STAYS DOWN', ''], small: !n.rights, curve: ['lean', null, '° from upright'],
    facts: [['On its back', n.rights ? 'gets up' : n.drivesInverted ? 'drives on' : 'stays down'], ['On its left side', yes(n.leftSide)], ['On its right side', yes(n.rightSide)], 'nose' in n && ['On its nose', n.nose ? 'goes on' : 'stays there'], 'tail' in n && ['On its tail', n.tail ? 'goes on' : 'stays there']] }; }
  if (t.what === 'hit') return { big: has(n.bestJ) ? [n0(n.bestJ), 'J'] : null, curve: ['speed', null, 'm/s'],
    facts: [has(n.hits) && ['Strikes', String(n.hits)], n.how && ['The best one', HOW[n.how] ?? n.how], has(n.targetSpeed) && ['The target flew at', `${n1(n.targetSpeed)} m/s`], has(n.ownDamage) && ['Broken on itself', n.ownDamage ? String(n.ownDamage) : 'nothing']] };
  if (t.what === 'spar') return { big: 'winner' in n ? [n.winner === 0 ? 'WON' : n.winner === 1 ? 'LOST' : 'DRAW', ''] : null, small: true, curve: ['amps', null, 'A'],
    facts: [has(n.seconds) && ['After', `${n1(n.seconds)} s`], Array.isArray(n.hits) && ['Hits it landed', `${n.hits[0]}, the other ${n.hits[1]}`], Array.isArray(n.dealtJ) && ['Energy it dealt', `${n0(n.dealtJ[0])} J, the other ${n0(n.dealtJ[1])} J`]] };
  return { big: null, curve: ['amps', null, 'A'], facts: [has(n.seconds) && ['Took', `${n1(n.seconds)} s`]] };
}
// Why a test went badly, one by one: what stands in its report under "Does not run". [{ say, ids }], or null when the report has no such list
export function whys(t, model) {
  const lines = String(t.text ?? '').split('\n'), from = lines.findIndex((l) => /^Does not run:/.test(l));
  if (from < 0) return null;
  const list = [];
  for (const l of lines.slice(from + 1)) {
    const [, id, say] = l.match(/^ +([\w-]+): (.+)$/) ?? [];
    if (!say) break;
    const item = model?.items.find((i) => i.id === id), link = model?.links?.findIndex((x) => x.id === id) ?? -1, name = String(item?.label ?? link?.label ?? id).replace(/^(.+)_([lr])$/, (_, what, side) => `${side === 'l' ? 'left' : 'right'} ${what}`).replace(/_/g, ' ');
    list.push({ say: `${say.startsWith(id) ? '' : `${name}: `}${say}`.replace(/^./, (c) => c.toUpperCase()), ids: item ? [id] : link > 0 ? model.items.filter((i) => i.link === link).map((i) => i.id) : [] });
  }
  return list.length ? list : null;
}
// The one sentence of a report that says what came of it: not its heading, and not a line of a table
export const gist = (t) => String(t.text ?? '').split('\n').map((l) => l.trim()).filter((l) => l && !/^[A-Z][A-Z -]+[,:]? /.test(l) && !/[▁▂▃▄▅▆▇█]/.test(l) && !/ {3,}/.test(l))[0] ?? t.said ?? '';
