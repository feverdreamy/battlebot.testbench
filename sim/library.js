// What a driver program finds ready besides drive(), set() and fire(): the few things that every program written by an agent
// had built by hand. Text, because it runs inside the sandbox (brain.js puts it into the prelude).
//
//   state('back off', 'too close')   goes to that state, with a word why. Nothing happens when it is in it already
//   state()  inState()               the state it is in ('start' at first) and the seconds since it went there
//   held('stuck', cond, 0.5)         true once cond has been true for 0.5 s without a break
//   every('look', 0.25)              true at once and then every 0.25 s
//   pid('turn', error, { p, i, d, most })    a controller. most: the limit of its answer, 1 when left out
//   slew('go', want, 4)              follows want by at most 4 a second, from 0
//   watch('gap', foe.gap)            a number for the people watching, up to four
//   sees('robot')                    the surest thing of that kind that a camera on board sees now, or null. Its bearing is from
//                                    where the front points now: what the machine has turned since the picture is taken off
//   giveUp()                         the machine is finished and says so: a knockout after 1 s
//
// What is called in another way than this still gives an answer, and one line in the log says what is wrong with it.
// Everything is remembered under the name it is given. pid and slew start afresh when they were not asked for 0.3 s: what they
// knew belongs to something that is over.

export const LIBRARY = `(({ here, once, show, clamp, wrap }) => {
  const FORGETS = 0.3, NAMES = 100, WATCHED = 4, KINDS = ['robot', 'rotor', 'piece'];
  const kept = { held: new Map(), every: new Map(), pid: new Map(), slew: new Map() };
  const fresh = { held: { from: null, t: -9 }, every: { next: -1 }, pid: { t: -9, sum: 0, was: 0, rate: 0 }, slew: { t: -9, x: 0 } };
  const mind = { state: 'start', why: '', since: 0, watched: new Map(), up: false };
  const turned = [];                                                    // [t, heading] of the last half second

  const known = (f, key) => {
    const names = kept[f];
    let own = names.get(key);
    if (own) return own;
    if (typeof key !== 'string') once('name ' + f, f + '(' + show(key).slice(0, 40) + ', …): first comes a name of your choice in quotation marks, ' + f + '("turn", …). What it remembers is kept under that name.');
    if (names.size >= NAMES) {
      once('names', f + '("' + key + '"): more than ' + NAMES + ' names. A name is for one thing that lasts, not a new one every tick.');
      names.delete(names.keys().next().value);
    }
    names.set(key, own = { ...fresh[f] });
    return own;
  };
  const number = (f, key, x) => {
    const v = +x;
    if (v - v === 0) return v;                                          // neither endless nor no number
    once(f + ' ' + (typeof key === 'string' ? key : ''), f + '("' + key + '"): ' + show(x) + ' is not a number. It counts as 0.');
    return 0;
  };
  // Seconds since this name was last asked for, null when that is too long ago or never was
  const step = (own, t) => {
    const dt = t - own.t;
    own.t = t;
    return dt <= FORGETS ? dt : null;
  };

  function state(name, why) {
    if (name === undefined) return mind.state;
    const word = String(name).slice(0, 40);
    if (word !== mind.state) Object.assign(mind, { state: word, since: here().t, why: '' });
    if (why !== undefined) mind.why = String(why).slice(0, 60);
    return mind.state;
  }
  const inState = (...given) => {
    if (given.length) once('inState', 'inState(' + show(given[0]).slice(0, 40) + '): it takes nothing and gives the seconds since the state began. Which one it is: state() === "' + show(given[0]).slice(0, 40) + '".');
    return here().t - mind.since;
  };

  function held(key, cond, seconds = 0) {
    const own = known('held', key), { t } = here();
    if (step(own, t) === null || !cond) own.from = null;
    if (!cond) return false;
    own.from ??= t;
    return t - own.from >= seconds - 1e-6;
  }

  function every(key, seconds) {
    const own = known('every', key), { t } = here();
    if (t < own.next - 1e-6) return false;
    own.next = t + number('every', key, seconds);
    return true;
  }

  function pid(key, error, { p = 1, i = 0, d = 0, most = 1 } = {}) {
    const own = known('pid', key), e = number('pid', key, error), dt = step(own, here().t);
    if (dt === null) Object.assign(own, { sum: 0, was: e, rate: 0 });
    else if (dt > 0) {
      own.rate += ((e - own.was) / dt - own.rate) * Math.min(1, dt / 0.03);       // over two ticks: one alone is mostly noise
      own.sum = i ? clamp(own.sum + e * dt, -most / Math.abs(i), most / Math.abs(i)) : 0;
      own.was = e;
    }
    return clamp(p * e + i * own.sum + d * own.rate, -most, most);
  }

  function slew(key, want, perSecond) {
    const own = known('slew', key), dt = step(own, here().t), to = number('slew', key, want);
    if (dt === null) own.x = 0;
    if (perSecond === undefined) once('slew rate ' + key, 'slew("' + key + '", want, perSecond): how much it may change in a second is missing. It takes 1.');
    const most = Math.abs(perSecond === undefined ? 1 : number('slew', key, perSecond)) * (dt ?? 1 / 60);
    own.x += clamp(to - own.x, -most, most);
    return own.x;
  }

  function watch(name, x) {
    const key = String(name).slice(0, 16);
    if (mind.watched.size >= WATCHED && !mind.watched.has(key)) { once('watch', 'watch(): ' + WATCHED + ' names are the most, "' + key + '" is left out.'); return; }
    if (typeof x === 'number' && Number.isFinite(x)) mind.watched.set(key, Number(x.toPrecision(3)));
    else once('watch ' + key, 'watch("' + key + '", ' + show(x).slice(0, 40) + '): that is not a number, so it is not shown. Words go into state(name, why).');
  }

  function sees(what = 'robot') {
    const { me } = here();
    let best = null, at = 0;
    if (!KINDS.includes(what)) once('sees ' + what, 'sees("' + show(what).slice(0, 40) + '"): a camera knows ' + KINDS.join(', ') + '.');
    else if (!Object.values(me.sensors ?? {}).some((s) => s.things || s.ok === false)) once('sees', 'sees() is always null: there is no camera on this machine.');
    for (const [from, s] of Object.entries(me.sensors ?? {})) {
      if (!s.ok || !s.things) continue;
      for (const thing of s.things) if (thing.what === what && !(best && best.sure >= thing.sure)) { best = { ...thing, age: s.age, from }; at = s.at; }
    }
    if (best) best.bearing = wrap(best.bearing + (turned.find(([t]) => t >= at - 0.009)?.[1] ?? me.heading) - me.heading);
    return best;
  }

  const giveUp = () => { mind.up = true; };

  /** After every tick: what stays of it. */
  function tell() {
    const { t, me } = here();
    turned.push([t, me.heading]);
    if (turned.length > 30) turned.shift();
    return { mind: [mind.state, mind.why, [...mind.watched]], up: mind.up };
  }

  return {
    api: { state, inState, held, every, pid, slew, watch, sees, giveUp },
    tell,
  };
})`;
