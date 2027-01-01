// From the first number of the count to the drawing on the result sheet. EVENT.
//
//   const finish = new Finish(stage, match, { words, people, light, replay, round, decided })
//   finish.count(event)       tape event { e: 'count', side, n, why, first }, first: a count begins, so every 1 has it
//   finish.counting()         → view or null, in every picture of the fight
//   finish.bell(event)        tape event { e: 'bell', how: 'knockout' | 'both' | 'time' | 'judges' | 'quiet', side, why }, or null when the tape simply ends
//   finish.after()            → view, until the last picture of the tape
//   finish.again()            is there a blow worth seeing once more?        finish.replaying(real) → { rate, view, done }
//   finish.talking(real)      → { view, done }: why it is over, whoever won, and last words when there are any
//   finish.drawing(real)      → { view, done }: up over the wreck, the drawing round it, the blue sheet
//   finish.sheet(taken)       → { svg, at: { x, y, w, h } }: that drawing as it lies on the screen, for the result page. taken: it is the page's from now on,
//                             with the blue sheet, and nothing here touches either any more
//   finish.last(words) .stop() .reset() .dispose()
//
// The drawing round the wreck: the machine as designed, seen from above, 1:1, flat on the floor under what is left of it, with the middle and the heading of its
// first body. Always flat: laid into the pose of the body it was a mere line when the machine lay on its side. A part that is still on is a thin line, one
// that is off is dashed where it belongs, and a line goes to where it lies now, with its name and the distance ('LiPo pack, 1.6 m').
// Which parts are off comes from the tape (off, split, gone), never from a guess.
import { Vector3 } from 'three';
import { dye } from '../box/type.js';
import { outlineOf } from './entrance.js';
import { secondsFor } from './faceoff.js';
import { LOOKS } from './light.js';
import { lies } from '../why.js';

const LOUD = 3;                      // from this number on the box goes dark for the one who lies there. Two seconds on its back happen in every fight
const GONE = 1.35;                   // s of tape without a higher number: it has moved again. The tape knows that beforehand, and then nothing stands there longer than
const DARK = 0.4;                    // s without light while the referee stands one up again
const BEAT = 0.8;                    // s, the time in which the next number would have come (sim/judge.js PACE 0.75)
const REASON = 2.2, WINNER = 3.0, FACE = 2.4, RISE = 2.0, DRAW = 1.5, READ = 1.4, BLUE = 0.6;          // s
const VEIL = 0.42;                   // of the blue sheet while the lines are drawn: a thin white line on a bright lid is not seen
const LABELS = 6;                    // names of lost parts on the drawing. More of them cannot be read
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), ease = (k) => { k = clamp(k); return k * k * (3 - 2 * k); };
const SVG = 'http://www.w3.org/2000/svg';

export class Finish {
  constructor(stage, match, { words, people = [], light, replay = null, round = 1, decided = () => true }) {
    Object.assign(this, { stage, match, words, people, light, player: replay, round, decided, told: null });
    this.reset();
  }

  reset() {
    this.stop();
    Object.assign(this, { counts: [null, null], counted: null, clock: 0, act: null, moments: null, playing: null, acts: null, heard: new Set(), reading: 0, risen: false, taken: false });
    this.blue?.remove();
    this.svg?.remove();
    this.blue = this.svg = this.lies = null;
  }

  last(words) { this.told = words; }
  saidBy(side) { return this.told?.find((w) => w.side === side && w.say)?.say ?? null; }
  get result() { return this.stage.tape?.result ?? null; }
  get winner() { return this.result?.winner ?? null; }

  // ---- the count

  // Until LOUD only the number stands there. Then the box goes down to less than half and one lamp stays on the one who lies there
  count(event) {
    const was = this.counts[event.side];
    this.counts[event.side] = { side: event.side, n: event.n, at: event.t ?? this.stage.t, why: event.why ?? was?.why ?? null, loud: event.n >= LOUD || Boolean(was?.loud) };
    this.tells();
  }

  // Both can be counted at the same time. There is one number and one lamp, and they belong to whoever is further down: they do not jump from one to the other
  tells() {
    const was = this.counted, now = this.counts.filter(Boolean).sort((a, b) => b.n - a.n || (b.side === was?.side) - (a.side === was?.side))[0] ?? null;
    this.counted = now;
    if (!now) { this.words.count(null); return; }
    const { why, side, n, loud } = now, who = this.match.sides[side]?.name;
    this.words.count(n, !loud ? null : lies(why, null) && who ? `${who} ${lies(why)}` : why);
    if (!loud || (was?.loud && was.side === side)) return;
    this.light.to(LOOKS.count, 0.25);
    this.light.follow(side);
  }

  counting() {
    const { t } = this.stage;
    for (const c of this.counts) if (c && ((t > c.at + (this.goesOn(c) ? GONE : BEAT) && c.n < 10) || t < c.at - 0.1)) this.up(c);          // after the ten nobody gets up
    const { counted } = this;
    return counted?.loud ? { name: 'count', side: counted.side, k: clamp((counted.n - LOUD) / (10 - LOUD)) } : null;
  }

  // Is there another number of this count on the tape, or may one still come? While the other one is counted too, the number does not change over for a tenth of a second
  goesOn({ side, n, at }) {
    const { tape } = this.stage;
    if (!tape?.events || this.counts[1 - side] || (tape.until ?? 0) < at + GONE) return true;
    return tape.events.some((e) => e.e === 'count' && e.side === side && e.n > n && !e.first && e.t > at && e.t < at + GONE);
  }

  // It moves again, and everything is on at once, unless the other one lies there too
  up(c) {
    this.counts[c.side] = null;
    this.tells();
    if (!c.loud) return;
    this.stage.place.cheer(0.6);
    if (!this.counted?.loud) { this.light.follow(null); this.light.to(LOOKS.full, 0.07); }
  }

  // One sentence of the referee. stood: he has put a mech on its feet again that nobody had struck. It lies there, the lamps go out, and when they are on again it stands
  referee({ side, stood = false, say }) {
    this.says = { text: say, left: secondsFor(say, 2.4), dark: stood ? DARK : 0 };
    this.words.line(say, true);
    if (!stood) return;
    if (this.counts[side]) this.up(this.counts[side]);
    this.light.follow(null);
    this.light.to(LOOKS.black, 0);
  }

  saying(real) {
    const { says } = this;
    if (!says) return;
    if (says.dark > 0 && (says.dark -= real) <= 0) this.light.to(this.counted?.loud ? LOOKS.count : LOOKS.full, 0.35);
    if ((says.left -= real) <= 0) this.quiet();
  }

  quiet() { if (this.says) { this.says = null; this.words.line(null); } }

  // A round of a mech fight is over, or somebody asks for time: nobody is counted any more
  rise() { for (const c of [...this.counts]) if (c) this.up(c); this.quiet(); }

  // ---- it is over

  bell() {
    const { side, loud } = this.counted ?? {};
    this.quiet();
    this.held = loud ? { name: 'count', side, k: 1 } : null;
    this.words.count(null);
    this.counted = null;
    this.counts = [null, null];
    this.light.follow(null);
    this.light.to(LOOKS.full, 0.07);
  }

  after() { return this.held; }

  // ---- once more

  again() {
    // the one that decided it is the last of them, and only that one, from one place: whoever has seen the fight does not want to see all of it again
    this.moments = [...(this.player?.pick(this.stage.tape, { round: this.round, last: this.result }) ?? [])].slice(-1);
    return this.moments.length > 0;
  }

  replaying(real) {
    if (!this.playing) {
      this.playing = this.moments.shift();
      if (!this.playing) return { rate: 0, done: true };
      this.player.play(this.playing, { looks: 1 });
    }
    const { rate, view = null, done } = this.player.step(real);
    if (done) { this.player.stop(); this.playing = null; }
    return { rate, view, done: done && !this.moments.length };
  }

  stop() {
    if (this.playing) this.player.stop();
    this.playing = null;
    this.moments = [];
    this.words.clear();
  }

  // ---- why, who won, and what they say

  talking(real) {
    this.acts ??= this.plan();
    this.act ??= this.begins(this.acts.shift() ?? this.word());
    if (!this.act) { this.acts = null; this.light.carry(0); return { view: this.held, done: true }; }
    const { act } = this;
    this.clock += real;
    const { first } = act, near = first && this.clock < FACE, from = first ? FACE : 0;
    this.held = near ? { ...first, k: clamp(this.clock / FACE) } : { ...act.view, k: act.k ?? clamp((this.clock - from) / (act.seconds - from)) };
    if (first && !near && !act.over) { act.over = true; this.cheer(0.9); }
    if (this.held.name === 'winner') this.light.beside(this.held); else if (this.held.name === 'seat') this.lit(this.held.side); else this.light.carry(0);
    if (this.clock < act.seconds) return { view: this.held, done: false };
    this.words.clear();
    this.act = null;
    const done = !this.acts.length && this.speaker() === null;
    if (done) this.acts = null;
    return { view: this.held, done };
  }

  // the hall gets up, and is heard
  cheer(k) { this.stage.place.cheer(k); this.stage.sound.play('cheers', { k }); }

  begins(act) { this.clock = 0; act?.begin(); return act; }

  // Before a lamp goes on over anybody it stands there in words why it is over, unless everybody has seen it (somebody was counted out).
  // The lens is near one of them and has the other behind it: from the wall, where they faced each other, a post may stand before whoever ended up in a corner
  plan() {
    const { winner, result } = this, plain = result?.say ?? null, seen = /knock/.test(result?.how ?? '') && winner !== null, acts = [];
    // nobody has won: then both are shown, whoever sits in them first
    if (winner === null && plain) acts.push({ first: this.face(0, 'stare'), view: this.face(1, 'stare') ?? { name: 'stare', side: null }, seconds: Math.max(this.face(0) ? FACE * 2 : 3.4, secondsFor(plain)), begin: () => { this.light.follow(null); this.light.to(LOOKS.full, 0.3); this.stage.sound.play('hornEnd'); this.cheer(0.9); this.words.line(plain); } });
    else if (!seen && plain) acts.push({ view: { name: 'count', side: winner }, seconds: REASON, begin: () => { this.light.to(LOOKS.count, 0.3); this.words.line(plain); } });
    if (winner !== null) acts.push(this.decided() ? this.named(winner) : this.standing(winner));
    return acts;
  }

  // A cab has a roof: the lamps of the box do not reach whoever sits in it. A small one is carried beside the lens
  lit(side) {
    const head = this.people.find((p) => p.side === side)?.eye(), eye = this.stage.camera?.position; if (!head || !eye) return; const far = head.distanceTo(eye);
    this.light.carry(0.022 * far * far, [eye.x, eye.y, eye.z + 0.35], [head.x, head.y, head.z]);
  }

  // A large machine has somebody in it: them first, near, and then what they have won with
  face(side, otherwise) { return this.stage.size === 'large' && this.people.some((p) => p.side === side && p.place === 'cab') ? { name: 'seat', side, otherwise } : null; }

  // What the match tells of them is from before it: the win one has just seen belongs to it
  named(winner) {
    const { wins, bestOf } = this.match, now = wins.map((n, k) => n + (k === winner ? 1 : 0)), who = this.match.sides[winner], match = bestOf > 1 ? `wins the match, ${now[winner]} to ${now[1 - winner]}` : null, record = who.record && { ...who.record, won: (who.record.won ?? 0) + 1 };
    return {
      view: { name: 'winner', side: winner }, first: this.face(winner, 'winner'), seconds: this.face(winner) ? FACE + WINNER * 0.9 : WINNER,
      begin: () => { this.light.to(LOOKS.winner, 0.25); this.light.follow(winner); this.words.name({ ...who, record, match, kg: null, side: winner }); this.stage.sound.play('hornEnd'); this.cheer(1); this.mood(winner); },
    };
  }

  // Who has said something after the last round that has not been shown yet: the winner first. An agent answers as fast as its model does, so its sentence may
  // come at any time. Nobody is waited for; what comes while the drawing is made is read there
  speaker() {
    if (!this.decided()) return null;
    const { winner } = this, order = winner === null ? [0, 1] : [winner, 1 - winner];
    return order.find((side) => !this.heard.has(side) && this.saidBy(side)) ?? null;
  }

  word() {
    const side = this.speaker();
    if (side === null) return null;
    const won = side === this.winner, text = this.saidBy(side);
    return {
      view: this.face(side, won ? 'winner' : 'count') ?? { name: won ? 'winner' : 'count', side }, k: won ? 1 : undefined, seconds: secondsFor(text) + 0.4,        // the lens stands still where the name was
      begin: () => { this.light.to(won ? LOOKS.winner : LOOKS.count, 0.2); this.light.follow(side); this.speak(side, text); },
    };
  }

  // Between two rounds only how the match stands
  standing(winner) {
    const { wins, sides } = this.match, now = wins.map((n, k) => n + (k === winner ? 1 : 0));
    return {
      view: { name: 'winner', side: winner }, first: this.face(winner, 'winner'), seconds: this.face(winner) ? FACE + WINNER * 0.9 : WINNER,
      begin: () => { this.light.to(LOOKS.winner, 0.25); this.light.follow(winner); this.cheer(1); this.words.line(`${sides[winner].name} takes round ${this.round}. It is ${Math.max(...now)} to ${Math.min(...now)}.`); },
    };
  }

  speak(side, text) {
    this.heard.add(side);
    const { by, name, colour } = this.match.sides[side];
    this.words.say({ by: by ?? name, text, colour, side });
    this.people.find((p) => p.side === side)?.talk(true, text);
  }

  mood(winner) { for (const p of this.people) p.mood(p.side === winner ? 'won' : 'lost'); }

  // ---- the drawing round the wreck

  drawing(real) {
    const side = 1 - this.winner;
    if (!this.risen) { this.risen = true; this.clock = 0; this.cheer(0.9); this.lone(); this.light.carry(0); this.light.to(LOOKS.wreck, 0.4); this.light.follow(side, 0.6); }
    this.clock += real;
    if (this.clock < RISE) return { view: { name: 'rise', side, k: ease(this.clock / RISE) }, done: false };
    this.lies ??= this.drawn(side);
    if (this.clock > RISE + DRAW) this.reads(real);
    const t = this.clock - RISE;
    this.show(clamp(t / DRAW), clamp((t - DRAW - READ) / BLUE));
    return { view: { name: 'wreck', side, k: 1 }, done: t >= DRAW + READ + BLUE };
  }

  // Only the wreck from here on: whoever stands behind the wall beside it would look into the drawing. The view changes at that moment, so nobody sees them go
  lone() { for (const p of this.people) p.show(false); }

  // A last word that came late lies under the drawing, and the drawing stays until it is read
  reads(real) {
    const side = this.speaker();
    if (!this.reading && side !== null) { this.reading = secondsFor(this.saidBy(side)); this.speak(side, this.saidBy(side)); }
    if (!this.reading) return;
    this.clock -= real;
    this.reading -= real;
    if (this.reading <= 0) { this.reading = 0; this.words.clear(); }
  }

  // Everything of the drawing at once, for whoever is in a hurry, and for as long as the result stands there
  still() {
    if (this.winner === null) return { name: 'stare', side: null, k: 1 };
    if (!this.decided()) return this.held ?? { name: 'stare', side: null, k: 1 };
    const side = 1 - this.winner;
    if (!this.lies && this.risen !== 'late') { this.risen = 'late'; this.lone(); this.light.carry(0); this.words.clear(); this.light.to(LOOKS.wreck, 0.1); this.light.follow(side, 0.6); return { name: 'wreck', side, k: 1 }; }
    this.lies ??= this.drawn(side);            // one picture later: the camera has to be up there before anything can be measured
    this.show(1, 1);
    return { name: 'wreck', side, k: 1, alone: this.taken ? ease((performance.now() - this.taken) / 900) : 0 };
  }

  show(lines, blue) {
    const { svg } = this;
    if (!svg || this.taken) return;
    if (this.blue) this.blue.style.opacity = Math.max(VEIL * ease(lines / 0.35), 0.95 * blue);
    svg.style.setProperty('--drawn', 1 - ease(lines / 0.7));
    svg.style.setProperty('--named', ease((lines - 0.6) / 0.4));
  }

  sheet(taken = false) { this.taken ||= taken && !!this.svg && performance.now(); return this.svg ? { svg: this.svg, at: { ...this.lies } } : null; }

  // Which parts are off, and where each of them lies now
  lost(side) {
    const { tape, fighters } = this.stage, fighter = fighters[side], off = new Set(), end = tape.result?.t ?? Infinity;
    for (const e of tape.events) if ((e.side ?? e.on) === side && ['off', 'split', 'gone'].includes(e.e) && e.t <= end + 5) for (const id of e.items ?? [e.item]) if (id) off.add(id);
    return outlineOf(fighter.model).filter((i) => off.has(i.id)).map((item) => ({ item, now: fighter.itemAt(item.id, new Vector3()) }));
  }

  drawn(side) {
    const { stage } = this, { root, camera, fighters } = stage, fighter = fighters[side], w = root.clientWidth, h = root.clientHeight, lay = flat(fighter), lost = this.lost(side), off = new Set(lost.map((l) => l.item.id));
    const see = ([x, y]) => { const p = new Vector3(x, y, 0).project(camera); return [((p.x + 1) * w) / 2, ((1 - p.y) * h) / 2]; }, u = h / 900;
    const svg = this.svg = make('svg', { viewBox: `0 0 ${w} ${h}`, width: w, height: h, class: 'night-drawing' }), bounds = [Infinity, Infinity, -Infinity, -Infinity];
    this.root(svg);
    for (const item of outlineOf(fighter.model)) {
      const points = item.plan.map(([x, y]) => see(lay(x, y)));
      for (const [x, y] of points) { bounds[0] = Math.min(bounds[0], x); bounds[1] = Math.min(bounds[1], y); bounds[2] = Math.max(bounds[2], x); bounds[3] = Math.max(bounds[3], y); }
      const d = `M${points.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`, gone = off.has(item.id);
      const more = gone ? { class: 'gone', style: `stroke-dasharray: ${9 * u} ${6 * u}` } : { class: 'whole', pathLength: 1 };
      svg.append(make('path', { d, ...more, 'stroke-width': ((gone ? 2.4 : item.mass > 0.35 ? 2 : 1.1) * u).toFixed(2) }));
    }
    this.leaders(svg, { lost, lay, see, u, w, h });
    return { x: bounds[0], y: bounds[1], w: bounds[2] - bounds[0], h: bounds[3] - bounds[1] };
  }

  // A line from where a part belongs to where it lies. The heaviest ones have their name on it, and no two names lie over each other. What flew further than the
  // picture reaches has its name where the line leaves it
  leaders(svg, { lost, lay, see, u, w, h }) {
    const taken = [], heavy = [...lost].sort((a, b) => (b.item.mass ?? 0) - (a.item.mass ?? 0)).slice(0, LABELS), edge = 26 * u, area = { x0: edge, y0: edge, x1: w - edge, y1: h - edge };
    for (const { item, now } of lost) {
      const home = lay(...middle(item.plan)), a = see(home), lies = see([now.x, now.y]), far = Math.hypot(now.x - home[0], now.y - home[1]);
      if (far < 0.04) continue;                                    // loose, but it has not gone anywhere
      const { at: b, out } = within(a, lies, area);
      svg.append(make('path', { d: `M${a.map(Math.round)}L${b.map(Math.round)}`, pathLength: 1, class: 'leader', 'stroke-width': (1.6 * u).toFixed(2) }));
      if (!out) svg.append(make('circle', { cx: b[0], cy: b[1], r: 4.5 * u, class: 'named' }));
      if (!heavy.some((l) => l.item === item)) continue;
      const text = `${short(item.name ?? item.id)}, ${far.toFixed(1)} m`, wide = text.length * 12 * u, left = out ? b[0] > a[0] : b[0] < a[0] ? b[0] - 14 * u - wide > 0 : b[0] + 14 * u + wide > w, x = b[0] + (left ? -14 : 14) * u;
      // beside the place where it lies, or over its line where that leaves the picture
      const over = (at) => a[1] + ((b[1] - a[1]) * (at - a[0])) / (b[0] - a[0] || 1), end = left ? x - wide : x + wide;
      let y = clamp(out ? Math.min(over(x), over(end), b[1] + 60 * u) - 10 * u : b[1] + 8 * u, 40 * u, h - 40 * u);
      while (taken.some((t) => Math.abs(t.y - y) < 30 * u && Math.abs(t.x - x) < 0.6 * (t.wide + wide))) y += y > h - 80 * u ? -90 * u : 30 * u;
      taken.push({ x, y, wide });
      svg.append(make('text', { x, y, class: 'named', 'text-anchor': left ? 'end' : 'start', 'font-size': 23 * u }, text));
    }
  }

  root(svg) {
    const { root } = this.stage;
    if (!document.getElementById('night-drawing-style')) document.head.append(Object.assign(document.createElement('style'), { id: 'night-drawing-style', textContent: STYLE }));
    this.blue ??= Object.assign(document.createElement('div'), { className: 'night-blue' });
    this.blue.style.backgroundImage = `url(${dye(1400, 800)})`;
    root.append(this.blue, svg);
  }

  dispose() { this.reset(); }
}

const STYLE = `
.night-blue { position: absolute; inset: 0; background-size: 100% 100%; opacity: 0; pointer-events: none; }
.night-drawing { position: absolute; inset: 0; pointer-events: none; overflow: visible; font-family: "National Park", system-ui, sans-serif; font-weight: 600; --drawn: 1; --named: 0; }
.night-drawing path { fill: none; stroke: #eef1ff; stroke-linejoin: round; stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: var(--drawn); }
.night-drawing path.whole { opacity: .85; }
.night-drawing path.gone { stroke-dashoffset: 0; opacity: calc(1 - var(--drawn)); }
.night-drawing path.leader { opacity: var(--named); stroke-dashoffset: calc(1 - var(--named)); }
.night-drawing .named { fill: #eef1ff; opacity: var(--named); }
.night-drawing text { paint-order: stroke; stroke: rgba(10,12,40,.55); stroke-width: 5px; stroke-linejoin: round; }
`;

// 'Own wheel, 160 x 20 mm, EVA foam on Nylon print (PA12)' is a wheel to somebody who looks at a wreck
function short(name) {
  const first = name.split(',')[0].replace(/^Own /, '');
  return first[0].toUpperCase() + first.slice(1);
}

// As far along the line from a to b as the area reaches
function within(a, b, { x0, y0, x1, y1 }) {
  let k = 1;
  for (const [n, low, high] of [[0, x0, x1], [1, y0, y1]]) {
    const d = b[n] - a[n];
    if (b[n] > high && d > 0) k = Math.min(k, (high - a[n]) / d); else if (b[n] < low && d < 0) k = Math.min(k, (low - a[n]) / d);
  }
  k = Math.max(0, k);
  return { at: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], out: k < 1 };
}

const make = (name, attributes, text) => { const e = document.createElementNS(SVG, name); for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v); if (text) e.textContent = text; return e; };
const middle = (plan) => { const xs = plan.map((p) => p[0]), ys = plan.map((p) => p[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; };

// The frame of the machine at rest, laid flat on the floor under its first body. On its nose or tail the heading comes from its left side
export function flat({ at, quat, model }) {
  const com = model.com ?? [0, 0, 0], nose = new Vector3(1, 0, 0).applyQuaternion(quat), left = new Vector3(0, 1, 0).applyQuaternion(quat);
  const turn = Math.hypot(nose.x, nose.y) > 0.4 ? Math.atan2(nose.y, nose.x) : Math.atan2(-left.x, left.y), cos = Math.cos(turn), sin = Math.sin(turn);
  return (x, y) => [at.x + ((x - com[0]) * cos - (y - com[1]) * sin) / 1000, at.y + ((x - com[0]) * sin + (y - com[1]) * cos) / 1000];
}
