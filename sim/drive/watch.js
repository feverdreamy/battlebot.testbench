// What a pilot is told of the fight it drives: how it stands when it is asked, what came of the last stretch and of a whole round,
// and what its body can still do. Facts in numbers, no advice. Of the other machine only what anybody in the hall could see:
// where it is, how it stands, where it was struck, what fell off.
import { limbName } from './seat.js';

const { round, abs, max, min, hypot, cos, sin } = Math;
const ONE_BLOW = 0.25;               // s: teeth touch many times in a blow. This long it is the same one
const MOST = 6;                      // blows told one by one
const list = (a, most = MOST) => (a.length > most ? [...a.slice(0, most - 1), `${a.length - most + 1} more`] : a).join(', ');
const tally = (all) => [...new Set(all)].map((k) => { const n = all.filter((x) => x === k).length; return n > 1 ? `${n} ${k}s` : `a ${k}`; });
const way = (deg) => (abs(deg) < 12 ? 'straight in front of you' : abs(deg) > 150 ? 'behind you' : `${round(abs(deg))}° to your ${deg > 0 ? 'left' : 'right'}`);
const J = (all) => round(all.reduce((n, b) => n + b.J, 0));
const m1 = (x) => (x < 1 ? x.toFixed(2) : x.toFixed(1));

/** How a machine lies or stands, as somebody in the hall would say it. */
function stance(seat, up) {
  const { mode } = seat.helm;
  if (seat.whole.ground.carried && seat.lying) return mode === 'rise' ? 'getting up' : 'down on the floor';
  if (seat.whole.ground.carried) return mode === 'kneel' ? 'kneeling' : 'on your feet';
  return up < -0.5 ? 'upside down' : abs(up) < 0.5 ? 'on your side' : 'the right way up';
}
const hers = (text) => text.replace('your feet', 'its feet').replace('your side', 'its side');

/** What a body can still do, set beside how it was built. Empty when nothing is different. */
export function able(seat, when = (t) => `${t.toFixed(1)} s`) {
  const { helm: { body }, whole, lost } = seat, out = [], limbs = Object.values(body.limbs), left = limbs.filter((l) => !l.lost);
  if (lost.size) {
    out.push(`Gone: ${[...lost].map(([name, t]) => `your ${limbName({ name })} (${name}, since ${when(t)})`).join(', ')}.`);
    out.push(left.length ? `Left to you: ${left.map((l) => `${limbName(l)} (${l.name})`).join(', ')}.` : 'No limb is left on it.');
  }
  const dead = Object.values(body.motors).filter((m) => m.why && !whole.motors[m.id]?.why).map((m) => `${m.id} (${m.why})`);
  if (dead.length) out.push(`No longer driven: ${list(dead)}.`);
  const not = new Map();
  for (const [word, w] of Object.entries(body.words)) if (w.not && !whole.words[word]?.not) { const why = w.not.split('. ')[0].replace(/\.$/, ''); not.set(why, [...(not.get(why) ?? []), word]); }
  for (const [why, words] of not) out.push(`${words.join(', ')}: no longer, ${why}.`);
  const [now, was] = [body.ground, whole.ground];
  if (now.on !== was.on) out.push(`It stands on ${now.on} now.`);
  if (now.top > 0 && now.top < 0.95 * was.top) out.push(`${m1(now.top)} m/s at most, it was ${m1(was.top)}.`);
  return out;
}

export class Watch {
  constructor(bout, seats) {
    Object.assign(this, { bout, seats, names: bout.machines.map((m) => m.robot.name), worth: bout.judge.felt ?? 3, bells: [] });
    this.round = this.none();
    this.clear(0);
    bout.listeners.push((r) => this.blow(r));
  }

  none() { return { blows: [[], []], falls: [[], []] }; }

  // bell: when the round began, because everything is told in seconds of the round
  clear(bell) {
    if (bell !== this.bells.at(-1)) { this.bells.push(bell); this.round = this.none(); }
    this.from = this.bout.time; this.breaks = []; this.blows = [[], []]; this.falls = [[], []]; this.gone = [[], []]; this.fastest = [0, 0]; this.nearest = [Infinity, Infinity];
  }

  when(t) {
    const k = max(0, this.bells.findLastIndex((b) => b <= t + 1e-6)), text = `second ${max(0, t - this.bells[k]).toFixed(1)}`;
    return k === this.bells.length - 1 ? text : `${text} of round ${k + 1}`;
  }

  // Called 60 times a second by the worker
  look() {
    this.seats.forEach((seat, i) => {
      const { now, lying } = seat, open = this.falls[i].at(-1);
      if (!now) return;
      this.fastest[i] = max(this.fastest[i], hypot(now.me.vx, now.me.vy));
      if (now.foe) this.nearest[i] = min(this.nearest[i], now.foe.gap);
      // one on legs lies when its helm says so, one on wheels or tracks when it is on its side or its back
      const down = seat.whole.ground.carried ? lying : now.me.up < (this.down?.[i] ? 0.7 : 0.5);
      if (down && !this.down?.[i]) { const fall = { t: this.bout.time, up: null, with: now.foe?.gap < 0.03, why: seat.helm?.why?.text ?? null, seat }; this.falls[i].push(fall); this.round.falls[i].push(fall); }
      if (!down && open && open.up === null) open.up = this.bout.time;
      (this.down ??= [false, false])[i] = down;
    });
  }

  blow(r) {
    if (r.by === undefined || r.on === undefined || r.by === null || !(r.J > 0) || !this.blows[r.by]) return;
    const at = this.bout.time, all = this.blows[r.by], same = all.findLast((b) => b.with === r.with && at - b.t < ONE_BLOW);
    if (same) { same.J += r.J; same.speed = max(same.speed, r.speed ?? 0); same.t = at; if (r.J > same.most) Object.assign(same, { most: r.J, item: r.item, place: this.place(r) }); return; }
    const blow = { from: at, t: at, J: r.J, most: r.J, with: r.with, item: r.item, place: this.place(r), speed: r.speed ?? 0 };
    all.push(blow); this.round.blows[r.by].push(blow);
  }

  /** Who has just struck this one, with what: { by, with, J }, or nothing. A limb that comes off was taken by somebody, or it came off by itself */
  whoStruck(side) {
    const b = this.blows[1 - side].findLast((x) => this.bout.time - x.t < 0.3);
    return b ? { by: 1 - side, with: b.with, J: round(b.J * 10) / 10 } : {};
  }

  // Where on a machine it was struck: a limb has its name, the rest front, back, left, right
  place(r) {
    const m = this.bout.machines[r.on], seat = this.seats[r.on];
    if (!m || !r.at) return 'it';
    const link = m.robot.links[m.items.find((x) => x.id === r.item)?.link]?.id, limb = link && Object.values(seat.whole.limbs).find((l) => l.links?.includes(link));
    if (limb) return `its ${limbName(limb)}`;
    const h = m.heading(), dx = r.at[0] - m.frame.com[0], dy = r.at[1] - m.frame.com[1], dz = r.at[2] - m.frame.com[2], edge = 0.02 + 0.05 * (seat.whole.size[0] || 0.4);
    const f = cos(h) * dx + sin(h) * dy, l = -sin(h) * dx + cos(h) * dy;
    if (dz > edge && dz > abs(f) && dz > abs(l)) return 'its top';
    return `its ${f > edge ? 'front ' : f < -edge ? 'back ' : ''}${l > edge ? 'left' : l < -edge ? 'right' : 'middle'}`;
  }

  // What lies on the floor can be seen: a wheel is a wheel, the rest are parts
  fallen(side, id) { const kind = this.bout.machines[side].items.find((x) => x.id === id)?.def?.kind; return ['wheel', 'tyre', 'track', 'blade', 'hammer'].includes(kind) ? kind : 'part'; }

  hear(e) {
    if (e.e === 'off' && e.items) this.gone[e.side]?.push({ t: e.t, items: e.items });
    if (e.e === 'ref' && e.break) this.breaks.push(this.bout.time);
  }

  // How it stands at this moment for one of them. facts: the same as numbers, for the tests
  situation(i) {
    const seat = this.seats[i], other = this.seats[1 - i], { me, foe } = seat.now, them = this.names[1 - i], when = (t) => this.when(t);
    const broken = Object.entries(me.links).filter(([, l]) => l.ok === false).map(([id, l]) => `${id} (${l.why})`), hot = Object.entries(me.motors ?? {}).filter(([, m]) => m.temp > 90).map(([id, m]) => `${id} ${round(m.temp)} °C`);
    const lost = [...other.lost.keys()].map((name) => limbName({ name }));
    const facts = { t: this.bout.time, gap: foe?.gap ?? 9, bearing: foe?.bearing ?? 0, facing: foe?.facing ?? 0, up: me.up, foeUp: foe?.up ?? 1, lying: seat.lying, foeLying: other.lying, hurt: me.hurt, battery: me.battery, stuck: !!me.stuck, count: me.count ?? 0, foeCount: foe?.count ?? 0, broken: broken.length };
    const hurt = me.hurt ?? 0;
    const damage = hurt > 0 && hurt < 0.005 ? 'less than 1%' : !hurt && this.gone[i].length ? 'part' : `${round(100 * hurt)}%`;
    const theirs = hers(stance(other, foe?.up ?? 1)), can = able(seat, when);
    const text = [
      `You: ${damage} of your machine is gone or ruined, battery ${round(100 * (me.battery ?? 1))}%${me.gas ? `, gas ${round(100 * me.gas)}%` : ''}. You are ${stance(seat, me.up)}${me.stuck ? ' and stuck' : ''}${me.count ? `, and the referee has counted to ${me.count}` : ''}.`,
      can.length ? `YOUR BODY NOW. ${can.join(' ')}` : broken.length ? `No longer works on yours: ${list(broken)}.` : 'Everything on yours works.',
      hot.length ? `Hot: ${list(hot)}.` : null,
      foe ? `${them} is ${foe.gap.toFixed(2)} m away from your nearest edge, ${way(foe.bearing)}, ${theirs}${/feet|right way/.test(theirs) ? `, and has you ${abs(foe.facing) < 30 ? 'in front of it' : abs(foe.facing) > 120 ? 'behind it' : `at its ${foe.facing > 0 ? 'left' : 'right'} side`}` : ''}.${foe.count ? ` The referee has counted it to ${foe.count}.` : ''}${foe.hurt > 0.05 ? ` About ${round(foe.hurt * 10) * 10}% of it is gone or ruined.` : ''}${lost.length ? ` It has lost its ${list(lost)}.` : ''}` : null,
    ].filter(Boolean).join('\n');
    return { text, facts };
  }

  // What came of the stretch, for one of them. Of its own blows it hears where on the other they landed, seen from outside
  report(i) {
    const seat = this.seats[i], felt = (b) => b.J >= this.worth, mine = this.blows[i].filter(felt), theirs = this.blows[1 - i].filter(felt), when = (t) => this.when(t), end = this.bout.time;
    const what = (b, own) => (own ? `on your ${b.item ?? 'machine'}` : `${b.with ? `${b.with} ` : ''}on ${b.place}`);
    const top = (all, own) => [...all].sort((a, b) => b.J - a.J).slice(0, MOST).sort((a, b) => a.from - b.from).map((b) => `${when(b.from)} ${what(b, own)}, ${b.speed.toFixed(1)} m/s, ${round(b.J)} J`).join('; ');
    const light = this.blows[i].reduce((best, b) => (b.J > (best?.J ?? 0.1) ? b : best), null);          // of the touches that were no blows
    const own = this.gone[i].flatMap((g) => g.items), other = this.gone[1 - i].flatMap((g) => g.items.map((id) => this.fallen(1 - i, id)));
    const fell = [...this.falls[i].map((f) => ({ ...f, who: 'You' })), ...this.falls[1 - i].map((f) => ({ ...f, who: 'They' }))].sort((a, b) => a.t - b.t);
    return [
      mine.length ? `You landed ${mine.length} (${J(mine)} J): ${top(mine)}.` : light ? `You landed nothing: from ${round(this.worth)} J on it is a blow, the hardest of your touches had ${light.J.toFixed(1)} J: ${what(light)} at ${when(light.from)}, ${light.speed.toFixed(1)} m/s.` : this.nearest[i] < 0.015 ? 'You landed nothing. You were up against them, but nothing of yours struck them.' : `You landed nothing. The nearest you came was ${max(0, min(99, this.nearest[i])).toFixed(2)} m.`,
      theirs.length ? `They landed ${theirs.length} (${J(theirs)} J): ${top(theirs, true)}.` : 'They landed nothing.',
      own.length ? `Came off you: ${list(own)}.` : null,
      other.length ? `Came off them: ${list(tally(other))}.` : null,
      ...fell.map((f) => `${f.who} went down at ${when(f.t)}${f.with ? ', the two of you against each other' : ''}${f.up ? ` and were up again at ${when(f.up)}` : ''}${f.who === 'You' && f.why ? `. Why: ${f.why}` : ''}${f.who === 'You' && !f.up && f.seat.helm?.why?.stays ? `. Since then: ${f.seat.helm.why.stays}` : ''}.`),
      this.breaks.length ? `You two hung together and nothing happened: the referee called “break” at ${list(this.breaks.map(when))}. After 25 seconds of leaning on each other you are pulled apart.` : null,
      `Your top speed was ${this.fastest[i].toFixed(1)} m/s.`,
      seat.fell ? `Your program stopped with an error: ${seat.fell}. From there your machine only stood.` : seat.nothing ? 'You had sent no program: your machine only stood.' : seat.idle !== null && end - seat.idle > 1 ? `Your program was over after ${(seat.idle - this.from).toFixed(1)} of ${round(end - this.from)} seconds, and then your machine only stood.` : null,
      seat.refused.length ? `Your body answered: ${seat.refused.join(' ')}` : null,
      seat.logs.length ? `Your log: ${seat.logs.slice(-8).join(' | ')}` : null,
    ].filter(Boolean).join('\n');
  }

  /** The whole round for one of them, when it is over: three lines. */
  rounded(i) {
    const felt = (b) => b.J >= this.worth, [mine, theirs] = [this.round.blows[i], this.round.blows[1 - i]].map((all) => all.filter(felt)), best = (all) => [...all].sort((a, b) => b.J - a.J)[0], [a, b] = [best(mine), best(theirs)];
    const count = (all, one, on) => (!one ? 'nothing' : all.length === 1 ? `one blow, ${round(one.J)} J on ${on} at ${this.when(one.from)}` : `${all.length} blows, ${J(all)} J, the hardest ${round(one.J)} J on ${on} at ${this.when(one.from)}`);
    const falls = (k) => this.round.falls[k].length, times = (n) => (n === 1 ? 'once' : `${n} times`), can = able(this.seats[i], (t) => this.when(t));
    return [
      `You landed ${count(mine, a, a?.place)}. They landed ${count(theirs, b, `your ${b?.item ?? 'machine'}`)}.`,
      falls(i) || falls(1 - i) ? `${[falls(i) ? `You went down ${times(falls(i))}` : null, falls(1 - i) ? `they went down ${times(falls(1 - i))}` : null].filter(Boolean).join(', ').replace(/^they/, 'They')}.` : null,
      can.length ? `Your body: ${can.join(' ')}` : 'Your body does everything it did at the start.',
    ].filter(Boolean).join('\n');
  }

  numbers(i) {
    const mine = this.blows[i].filter((b) => b.J >= this.worth);
    return { blows: mine.length, J: J(mine), nearest: this.nearest[i], idle: this.seats[i].idle, error: this.seats[i].fell ?? null, falls: this.falls[i].length, lost: [...this.seats[i].lost.keys()] };
  }
}
