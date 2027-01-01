// Tracks: an endless band of rubber round a sprocket and some rollers. It has no body of its own. Where a roller presses it on the
// ground there is a foot, made like a tyre (feet.js), only that its surface runs at the speed of the sprocket and what it drags
// comes back as pull on the sprocket. The feet of one band share the sprocket and its brake. That a tracked machine takes a lot
// of push to turn, load x grip x length / 4, is in no line of this: it comes of rows of feet that have to scrub sideways.
//
// In the finished robot (core/drives/track.js):
//   drive { type: 'track', id, use: item, to: link of the sprocket, by: [links of the rollers], circles: [{ link, r, at, axis, item }]
//           (m, inside of the band; the sprocket first), thick, cord (of its cords above its inside), width (m), grip, maxN }
//   A roller has a link of its own that spins, or it sits in feet that are bolted on: then `link` is what carries it and `at`, `axis` say where.
//
//   tracks = new Tracks(tread)
//   tracks.shoeOf(spin)      the band under that roller or sprocket, or null. shoe.mover moves like the band, shoe.band.hold brakes it
//   tracks.begin(dt)   tracks.after(dt)
//   tracks.stands(band, rolling)     { v, slip, N } of a band, for tread.ground()
//   tracks.bands             [{ side, id, item, off, speed (m/s), pull (N) }]
// Event: track { side, item, off: true, why: 'cut' | 'thrown' | 'torn' }

import { PUSH, sub, mul, addScaled, cross, dot } from './world.js';
import { Wheel, ghost, brakeOnly } from './feet.js';

const RUBBER = 4e6;                      // Pa, E* of the band and its lugs
const LOSS = 0.04;                       // of the load goes into bending the band round and round

export class Tracks {
  constructor(tread) {
    this.tread = tread;
    this.bout = tread.bout;
    this.bands = [];
    this.bySpin = new Map();
    for (const machine of this.bout.machines) {
      for (const drive of machine.robot.drives ?? []) if (drive.type === 'track') this.add(machine, drive);
    }
  }

  add(machine, drive) {
    const item = machine.byIndex.get(drive.use), sprocket = machine.links[drive.to]?.spin;
    if (!item || !sprocket || !drive.circles?.length) return;
    const band = {
      machine, side: machine.side, id: drive.id, item, drive, sprocket, off: false, speed: 0, pull: 0, shoes: [], fixed: [], hold: null, stood: false,
      r: drive.circles[0].r + (drive.cord ?? drive.thick / 2),                  // where the pull is: at the cords in the band
    };
    const feet = drive.circles.length, w = drive.width, t = drive.thick;
    for (const { link, r, at, axis, item: which } of drive.circles) {
      const own = machine.links[link]?.spin, spin = own ?? (at && machine.links[link] ? new Fixed(machine.links[link], at, axis, machine.byIndex.get(which)) : null);
      if (!spin) continue;
      const out = r + t, still = machine.robot.mass * 9.81 / Math.max(4, 2 * (feet - 1));
      const shoe = new Wheel(item, spin.link, machine, {
        kind: 'solid', r: out, w, rim: r, high: t, bar: 0, stop: 0.95 * t, volume: 0, grip: drive.grip ?? 0.45, stiff: 9, soft: 0.02,
        damp: 0.1, E: RUBBER, plain: RUBBER * Math.sqrt(2 * out * w) / 2, rimK: 3e6, carry: still,
      });
      shoe.still = still;
      shoe.c = 2 * Math.sqrt(shoe.t.plain * still / 9.81);
      shoe.bearer = spin.item ?? spin.link.items[0];                                       // takes the blows that come through the band
      shoe.band = band;
      shoe.spin = spin;
      shoe.mover = new Shoe(spin, band, out);
      shoe.drag = () => 0;                                                     // what the band costs is in band.hold
      band.shoes.push(shoe);
      if (own) this.bySpin.set(spin, shoe); else band.fixed.push(shoe);
    }
    if (!band.shoes.length) return;
    band.heavy = item.mass * band.r ** 2;                                      // what turns with the sprocket: the band and the rollers in it
    for (const shoe of band.shoes) if (shoe.spin !== sprocket && shoe.spin.own) band.heavy += shoe.spin.own * (band.r / shoe.mover.r) ** 2;
    this.bands.push(band);
    this.liftBand(band);
    this.burden(band);
  }

  /** The sprocket turns its band with it, and the drivetrain has to know: it works out from this what a motor may do in one step. */
  burden(band) {
    const { sprocket, bare } = band, { link } = sprocket;
    if (link.ease && sprocket.own > 0.7 * bare) link.ease = null;               // weighed anew without its band: that is no wheel that broke
    band.bare = sprocket.own;
    link.def.axisInertia = sprocket.own = band.own = band.bare + band.heavy;
  }

  /** The band's own shape must not rest on the floor: the feet carry it. Others still run into it. */
  liftBand(band) {
    band.item.aloft = band.item.body;                                          // and for every shape it gets later on: bent, sprung back, in pieces
    band.build = band.machine.build;                                           // counts up when shapes are made anew
    const { owners } = this.bout.box;
    for (const c of band.item.colliders ?? []) {
      const owner = owners.get(c.handle);
      if (!owner || !c.isValid()) continue;
      owner.aloft = true;                                                      // for form.js, which changes groups while metal bends
      c.setSolverGroups(PUSH.aloft);
    }
  }

  shoeOf(spin) {
    const shoe = this.bySpin.get(spin);
    if (!shoe || shoe.band.off || shoe.lost) return null;
    if (shoe.shapes !== spin.colliders || shoe.count !== spin.colliders.length) ghost(shoe, spin);
    return shoe;
  }

  feetOf(machine) { return this.bands.filter((b) => b.machine === machine && !b.off).flatMap((b) => b.shoes.filter((s) => !s.lost)); }

  begin(dt) {
    for (const band of this.bands) {
      if (band.off) continue;
      const { sprocket, machine } = band;
      const why = this.whyOff(band);
      if (why) { this.throwBand(band, why); continue; }
      if (band.build !== machine.build) this.liftBand(band);
      if (sprocket.own !== band.own) this.burden(band);                         // weigh() has put its own number there
      const axis = sprocket.worldAxis, load = band.shoes.reduce((s, x) => s + x.carried, 0);
      const nm = this.tread.brakes.nm(machine.side, sprocket.link.index) + LOSS * load * band.r;
      const hold = { spin: sprocket, cap: nm * dt, b: 0, rate: sprocket.rate, K: 1 / sprocket.inertia + dot(axis, sprocket.body.invI(axis)) };
      if (!band.stood) { brakeOnly(hold); hold.cap = 0; }                       // nothing on the ground: the brake has only the band to hold
      band.hold = hold;
      this.tread.holds.push(hold);
      band.stood = false;
    }
  }

  /** A band as one thing that rolls: under the middle of what its feet carry, at the speed of the band. */
  stands({ shoes, sprocket, r }, rolling) {
    const feet = shoes.filter((s) => !s.lost), N = feet.reduce((s, x) => s + x.carried, 0);
    const c = N > 0 ? feet.reduce((s, x) => addScaled(s, x.spin.centre, x.carried / N), [0, 0, 0]) : sprocket.centre;
    const out = N > 0 ? feet.reduce((s, x) => s + (x.r - x.pressed) * x.carried / N, 0) : r;
    return rolling(sprocket, c, out, sprocket.rate * r, N);
  }

  whyOff({ item, sprocket, machine, shoes, pull, drive }) {
    if (item.off || item.body !== machine.frame && item.body.loose) return 'cut';
    if (sprocket.body.loose !== item.body.loose) return 'thrown';
    for (const shoe of shoes) {
      if (shoe.spin.holds?.() ?? (shoe.spin.body.loose === item.body.loose && machine.links[shoe.link.index].spin === shoe.spin)) continue;
      if (!shoe.lost) shoe.lost = true;
      if (shoes.filter((s) => s.lost).length > 1 || shoe === shoes.at(-1)) return 'thrown';       // an end of it: nothing keeps it tight
    }
    return pull > (drive.maxN ?? Infinity) ? 'torn' : null;
  }

  throwBand(band, why) {
    const { bout } = this, { item, machine } = band;
    band.off = true;
    item.aloft = null;
    for (const shoe of band.shoes) {
      this.bySpin.delete(shoe.spin);
      for (const c of shoe.spin.colliders ?? []) {
        if (!c.isValid()) continue;
        c.setSolverGroups(PUSH.all);
        const owner = bout.box.owners.get(c.handle);
        if (owner) owner.ghost = false;
      }
    }
    if (band.sprocket.own === band.own) band.sprocket.link.def.axisInertia = band.sprocket.own = band.bare;
    bout.event({ t: bout.time, e: 'track', side: machine.side, item: item.id, off: true, why });
    if (item.off || bout.hurtless || !bout.damage?.detach) return;
    item.off = true;
    bout.damage.detach(machine, item.body, [item], { why: 'broke', say: `${item.id}: the track is off (${why})` });
  }

  after(dt) {
    for (const band of this.bands) {
      if (band.off) continue;
      const { sprocket } = band;
      band.speed = sprocket.rate * band.r;
      let pull = 0;
      for (const shoe of band.shoes) {
        const { spin, mover } = shoe;
        pull += mover.along / dt;
        mover.along = 0;
        if (spin !== sprocket && spin.own && !shoe.lost) spin.w = dot(spin.body.ang, spin.worldAxis) + mover.sense * band.speed / mover.r;      // rollers go with it
        shoe.carried = shoe.load;
        shoe.pressed = shoe.squash;
        shoe.load = shoe.side = shoe.squash = 0;
      }
      band.pull = Math.abs(pull);
    }
  }
}

/** A roller in feet that are bolted to the machine: a place on what carries it, and an axis. */
class Fixed {
  constructor(link, at, axis, item) { Object.assign(this, { link, at, axis, item, own: 0, colliders: [], home: item?.body ?? link.body }); }

  get body() { return this.item?.body ?? this.link.body; }
  get centre() { return this.body.toWorld(this.at); }
  get worldAxis() { return this.body.dirToWorld(this.axis); }
  holds() { return this.item ? !this.item.off && this.item.body === this.home : true; }
}

/** The outside of the band where it runs round one roller. */
class Shoe {
  constructor(spin, band, out) {
    this.spin = spin;
    this.band = band;
    this.out = out;                      // m from the axle to the ground side
    this.r = out - band.drive.thick;     // to its inside
    this.along = 0;
    this.sense = dot(spin.axis, band.sprocket.axis) < 0 ? -1 : 1;              // an idler may be drawn with its axle the other way round
  }

  get body() { return this.spin.body; }
  get link() { return this.spin.link; }
  get centre() { return this.spin.centre; }
  get worldAxis() { return this.sense < 0 ? mul(this.spin.worldAxis, -1) : this.spin.worldAxis; }
  get rate() { return this.band.sprocket.rate * this.band.r / this.out; }

  // Straight along under the roller: the band lies flat there, however far out the point is. The rows of one step ask for the
  // same point again and again, and until the body has moved the answer is the same.
  way(p) {
    const { pos, rot } = this.body;
    if (this.asked === p && this.pos === pos && this.rot === rot) return this.answer;
    const axis = this.worldAxis, d = sub(p, this.centre), out = addScaled(d, axis, -dot(d, axis)), size = Math.hypot(out[0], out[1], out[2]) || 1;
    this.asked = p; this.pos = pos; this.rot = rot;
    return (this.answer = mul(cross(axis, out), 1 / size));
  }

  velocityAt(p) { return addScaled(this.body.velocityAt(p), this.way(p), this.band.sprocket.rate * this.band.r); }

  // The push along the band turns the sprocket. The axles feel all of it, and the twist that the sprocket keeps back.
  split(j, p) {
    const { r, sprocket } = this.band, b = this.body, along = r * dot(this.way(p), j);
    return { along, onBody: addScaled(cross(sub(p, b.com), j), sprocket.worldAxis, -along) };
  }

  impulse(j, p) {
    const { along, onBody } = this.split(j, p), { sprocket, r } = this.band, b = this.body;
    sprocket.w += along / sprocket.inertia;
    this.along += along / r;
    this.band.stood = true;
    b.vel = addScaled(b.vel, j, 1 / b.mass);
    b.twist(onBody);
  }

  give(j, p) {
    const { along, onBody } = this.split(j, p), { sprocket, r } = this.band, b = this.body, turn = b.invI(onBody);
    const own = along / sprocket.inertia - dot(turn, sprocket.worldAxis);
    return addScaled(addScaled(cross(turn, sub(p, b.com)), j, 1 / b.mass), this.way(p), own * r);
  }
}

