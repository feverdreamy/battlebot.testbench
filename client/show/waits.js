// WHILE THE BELL HAS TO WAIT. What is seen of the two when nobody says anything: a walk round each machine, its weapon, its motor, what it stands on, whoever built
// it, both of them from a corner under the roof, from among the people, over a shoulder. No picture comes twice in one evening, and none that the entrance had.
//
//   const waits = new Waits(stage, { kind, size, people, been })      been: ['gate 0', …], what the entrance shows
//   waits.next(side, before)  → a shot, never one like `before`      side: who is waited for, or null while only the fight is being worked out
//   waits.saw(name, side)     that picture was used for something else
//   shot.at(k)                → { name, side, k, … }, a view for show/camera.js. shot.long: s
//
// A walk is a view of camera.js that keeps one place for as long as it lasts (kept.ring): here that place moves, slowly.
const WALK = 8.5, LOOK = 6;                                      // s
const DEG = Math.PI / 180, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, k) => a + (b - a) * k, soft = (k) => k * k * (3 - 2 * k);
// Where a walk begins and how it goes, degrees from the way the machine looks, to its left. Never right in front: there the other one stands
const WALKS = [[34, 1], [-62, -1], [98, 1], [-26, 1], [66, 1], [-104, 1], [128, -1], [12, -1], [-84, 1], [48, -1]];

const keyOf = ({ name, side = null }, more = '') => `${name} ${side ?? ''}${more}`.trim();
const kindIn = (model, kinds) => (model?.items ?? []).filter((i) => kinds.includes(i.kind)).sort((a, b) => (b.mass ?? 0) - (a.mass ?? 0))[0]?.id;
function weaponIn(model) {
  const { items = [], links = [] } = model ?? {}, turns = (i) => { const l = links[i.link]; return l && ['spin', 'hinge', 'slide'].includes(l.type) && !l.wheel; };
  return items.filter((i) => turns(i) && !['wheel', 'track', 'sprocket'].includes(i.kind)).sort((a, b) => (b.mass ?? 0) - (a.mass ?? 0))[0]?.id;
}

export class Waits {
  constructor(stage, { kind = 'bot', size = 'small', people = [], been = [] } = {}) {
    Object.assign(this, { stage, kind, big: size === 'large', people, been });
    this.reset();
  }

  reset() { this.seen = new Set(this.been); this.shots = this.all(); }
  saw(name, side) { this.seen.add(keyOf({ name, side })); }

  // Everything there is of these two, by what it shows. The order is made in next()
  all() {
    const { stage, big, kind } = this, { size: wide = 7, lid = 3 } = stage.place ?? {}, half = wide / 2, list = [], add = (what, side, name, more = {}) => { const { long = LOOK, id = '', at } = more; list.push({ what, side, name, long, key: keyOf({ name, side }, id), at: at ?? ((k) => ({ name, side, k, ...more.view })) }); };
    const there = (side) => this.people.some((p) => p.side === side), corner = (x, y, z, dz = 0) => ({ long: LOOK + 1, id: ` ${x} ${y}`, at: (k) => ({ name: 'stare', side: null, k, at: [x * half, y * half, z + dz * k] }) });
    for (const side of [0, 1]) {
      const { model } = stage.fighters?.[side] ?? {}, arm = weaponIn(model), motor = kindIn(model, ['engine', 'motor', 'oilmotor', 'gearmotor', 'servo', 'ram']), foot = kindIn(model, ['wheel', 'track', 'rubbertrack', 'sprocket']);
      if (there(side)) add('who', side, 'speak');
      add('one', side, 'face');
      WALKS.forEach(([from, way], n) => add('walk', side, n % 2 ? 'loser' : 'winner', { long: WALK, id: ` ${n}`, at: (k) => ({ name: n % 2 ? 'loser' : 'winner', side, k, kept: { ring: this.round(side, from, way, k) } }) }));
      for (const item of new Set([arm, motor, foot].filter(Boolean))) add('close', side, 'part', { id: ` ${item}`, view: { item } });
      add('past', side, 'count');                                          // one low in front, the other one waiting behind it
      add('back', side, 'face', { id: ' back', view: { across: true } });
      if (big) add('past', side, 'over');
      if (big && kind === 'mech') { add('who', side, 'cab'); add('who', side, 'cabin'); }
      if (!big && kind === 'mech' && there(side)) { add('who', side, 'hood'); add('who', side, 'works', { id: ' back', view: { across: true } }); }
      add('plan', side, 'drawing');
    }
    // the hall: from up under the roof, from the floor with the people behind them, from beside the gate
    const up = big ? Math.min(6, lid * 0.85) : lid * 0.78, low = big ? 0.55 : 0.2;
    add('hall', null, 'stare', corner(-0.86, -0.86, up, big ? -0.8 : -0.12));
    add('hall', null, 'stare', corner(0.1, 0.92, low, big ? 0.3 : 0.05));
    add('hall', null, 'stare', corner(0.88, 0.80, up * 0.72));
    add('hall', null, 'stare', corner(-0.93, 0.34, big ? 1.8 : 0.7));
    if (!big) add('hall', null, 'floor');
    return list.filter((s) => !this.seen.has(s.key));
  }

  // A place on a circle round a machine, inside the walls
  round(side, from, way, k) {
    const { stage, big } = this, f = stage.fighters[side], half = (stage.place?.size ?? 7) / 2, lim = half - (big ? 0.7 : 0.12) , r = Math.max(f.size ?? 0.4, (f.tall ?? 0.3) * 0.55) * (big ? 2 : 2.1) + (big ? 2.6 : 0.65), a = ((side ? 180 - from : from) + ((side ? -way : way) * (big ? 0.55 : 0.2) * WALK * soft(k)) / r / DEG) * DEG;
    return [clamp(f.at.x + Math.cos(a) * r, -lim, lim), clamp(f.at.y + Math.sin(a) * r, -lim, lim)];
  }

  // What is wanted now, by turns; of that the first one nobody has seen. When all of it has been seen, and that is minutes, it begins anew
  next(side, before = null) {
    const own = side ?? null, turn = own === null
      ? [['walk', 0], ['close', 1], ['hall', null], ['who', 0], ['walk', 1], ['close', 0], ['past', 1], ['hall', null], ['who', 1], ['back', 0], ['close', 1], ['walk', 0], ['past', 0], ['plan', 1], ['one', 0], ['walk', 1], ['back', 1], ['one', 1]]
      : [['who', own], ['walk', 1 - own], ['hall', null], ['close', own], ['past', 1 - own], ['walk', own], ['who', 1 - own], ['one', own], ['close', 1 - own], ['hall', null], ['back', own], ['plan', own], ['one', 1 - own]];
    const fits = (s) => !this.seen.has(s.key) && !(before && before.name === s.name && (before.side ?? null) === s.side);
    for (let pass = 0; pass < 2; pass++) {
      for (let n = 0; n < turn.length; n++) {
        const [what, whose] = turn[(n + (this.turn ?? 0)) % turn.length], shot = this.shots.find((s) => s.what === what && s.side === whose && fits(s));
        if (shot) { this.turn = this.for === own ? ((this.turn ?? 0) + n + 1) % turn.length : 1; this.for = own; this.seen.add(shot.key); return shot; }
      }
      const rest = this.shots.find(fits);
      if (rest) { this.seen.add(rest.key); return rest; }
      this.seen.clear();
    }
    return this.shots[0];
  }
}
