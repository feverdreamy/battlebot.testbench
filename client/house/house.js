// The house: rooms next to and above each other, the store on top, a lift in every column. All rooms are one baked room, drawn once
// for each with its own colours, walls, light, robot and owner; the camera steps aside by one room each time (picture.js, each).
//   const house = new House({ renderer, scene, camera, picture, light, set, shadows });  house.grow(cols, rows)
//   house.room(seat)                 a room, empty and dark until somebody moves in. Seat 0 and 1 are at street level, 2 and 3 above them
//   house.welcome(room, who)         whose room that is: { id, name, own, wall }       house.furnish(room, { maker, shelf })  the light goes on
//   house.empty(room)                they have left: the room is as it was before
//   house.addStore(set, light, parts, stock)
//   house.update(dt, eye)            every frame, before the picture
//   house.moving                     for the yard: { store, roof, ceilings, wallA, wallB, shutters }, six empty groups. Whoever builds the hall
//                                    moves them; the house follows. The store, its roof and the ceilings are one piece and follow `store`,
//                                    in x and z; a back wall takes the shelf on it along. house.beyond: passes drawn after the house
import { Box3, Frustum, Group, MathUtils, Matrix4, Object3D, PointLight, Vector3 } from 'three';
import { AISLE, GATE, TAGS, tagNumber, W } from './plan.js';
import { fades } from './fade.js';
import { SHADE_BOX } from './shade.js';

const { smoothstep, lerp } = MathUtils, [SX, SZ] = W.step, N = TAGS.length;
const MIDDLE = [(W.x0 + W.x1) / 2, (W.y0 + W.y1) / 2, W.h / 2], DARK = 0.3, DIM = 0.15, LOOKED = 0.85, SWITCH = 0.6;
// a room without an owner: plain plaster and pale wood, and hardly any light
const EMPTY = { own: '#8a7a66', wall: '#b9b2a2', felt: '#8d9a92' };
const LIFT_LAMP = [W.shaft.x, W.shaft.y + 0.30, 1.20];
// seen from the street the rooms are lit a little more, and a little from the front
const HOME_LIGHT = 1.35, STREET = 0.8;
const ROOF_OVER = 0.06, _edge = new Vector3();               // metres the end of a roof reaches over the wall
export const COARSE = 7;                                     // metres before the front from which robots and parts are drawn coarsely
const towards = (now, goal, step) => (now < goal ? Math.min(goal, now + step) : Math.max(goal, now - step));

// How much of a wall is there. s: metres the camera is on its inner side, d: metres to its middle
const wallThere = (s, d) => smoothstep(s / Math.max(d, 0.01), -0.34, -0.12);

export class House {
  constructor({ renderer, scene, camera, picture, light, set, shadows }) {
    Object.assign(this, { renderer, scene, camera, picture, light, set, shadows, cols: 0, rows: 0 });
    Object.assign(this, { rooms: [], aisles: [], lifts: [], store: null, moved: [0, 0, 0, 0], turn: 0, dark: DARK, dim: DIM });
    this.moving = Object.fromEntries(['store', 'roof', 'ceilings', 'wallA', 'wallB', 'shutters'].map((name) => [name, Object.assign(new Group(), { name })]));
    this.frustum = new Frustum(); this.eyeAt = new Object3D(); this.everything = [];
    // one lamp for whatever burns, in whichever room that is: the number of lamps may never change, or all shaders are made again
    this.arc = new PointLight('#a9c8ff', 0, 4, 2); scene.add(this.arc);
    this.beyond = [];                                        // passes of the hall behind the house (yard)
    this.focus = null; this.far = false; this.bright = 1; this.street = 0;
    this.ground = null;                                      // stands in no room: has a turn of its own
    this.box = new Box3();
  }

  // ---- how large it is

  // So many rooms side by side and above each other. It only ever grows; the store goes up with it, and with the store whoever is there
  grow(cols, rows) {
    const higher = (rows - this.rows) * SZ;
    Object.assign(this, { cols, rows });
    while (this.aisles.length < cols) this.aisles.push(this.makeAisle(this.aisles.length));
    while (this.lifts.length < cols) this.lifts.push({ z: rows * SZ - higher, to: rows * SZ - higher });
    for (const lift of this.lifts) { const up = lift.to >= (rows * SZ - higher) - 0.01; if (up) { lift.z += higher; lift.to += higher; } }
    for (let seat = 0; seat < rows * 2; seat++) if (seat % 2 < cols && !this.room(seat)) this.rooms.push(this.makeRoom(seat));
    this.rooms.sort((a, b) => a.seat - b.seat);
    for (const place of [...this.aisles, ...this.rooms]) this.measure(place);
    this.box.set(new Vector3(W.x0 - W.t, W.y0, -W.slab), new Vector3(W.x0 + cols * SX, W.y1, rows * SZ + AISLE.high));
  }

  // What the crane has done to the house so far. true if it has moved
  follow() {
    const { store, wallA, wallB } = this.moving, now = [store.position.x, store.position.z, wallA.position.z, wallB.position.z];
    if (now.every((v, k) => v === this.moved[k])) return false;
    this.moved = now;
    for (const aisle of this.aisles) this.measure(aisle);
    for (const r of this.rooms) if (r.shelf) r.shelf.position.z = this.sunk(r);
    this.picture.fresh = true;                               // nothing of the picture before may show through
    return true;
  }

  sunk({ col }) { return this.moved[2 + col] ?? 0; }

  room(seat) { return this.rooms.find((r) => r.seat === seat) ?? null; }

  // Where a place is, and its box
  measure(place) {
    const { col, shift } = place, aisle = this.aisles.includes(place), last = col === this.cols - 1;
    if (aisle) place.row = this.rows;
    shift[0] = col * SX + (aisle ? this.moved[0] : 0); shift[1] = place.row * SZ + (aisle ? this.moved[1] : 0);
    const x = W.x0 - W.t + shift[0], wide = SX + (aisle || last ? W.t : 0), z = shift[1];
    place.box.min.set(x, W.y0, z - W.slab);
    place.box.max.set(x + wide + (aisle ? 0 : W.t), W.y1 + W.t, z + (aisle ? AISLE.high + 0.2 : W.h));
    place.middle.set(MIDDLE[0] + shift[0], MIDDLE[1], MIDDLE[2] + z);
  }

  makePlace(more) {
    const place = { shift: [0, 0], lit: DARK, wanted: DARK, here: 1, fade: new Float32Array(N).fill(1), content: new Group(), box: new Box3(), middle: new Vector3(), ...more };
    this.scene.add(place.content); this.everything.push(place.content);
    return place;
  }

  // One piece of the store above every column. taken: who is up there, or on the way: only one at a time
  makeAisle(col) {
    const aisle = this.makePlace({ key: `aisle ${col}`, col, row: this.rows, taken: null, lit: DIM, wanted: DIM });
    aisle.pass = { shift: aisle.shift, apply: () => this.turnToAisle(aisle), prepare: () => this.shadowsOf(aisle) };
    return aisle;
  }

  makeRoom(seat) {
    const room = this.makePlace({ key: `room ${seat}`, seat, col: seat % 2, row: seat >> 1, maker: null, shelf: null, plate: null, who: null, name: '', ...EMPTY, gate: 0, gateTo: 0 });
    room.pass = { shift: room.shift, apply: () => this.turnToRoom(room), prepare: () => this.shadowsOf(room) };
    room.place = room;                                       // where its owner is: here, or in an aisle of the store
    return room;
  }

  // ---- who is in it

  welcome(room, who) { Object.assign(room, { who, name: who.name, own: who.own, wall: who.wall, felt: who.felt }); }

  // Owner, robot and shelf have arrived (resident.js). They bring a tool box and trays, so the loose tools of the set stay away
  furnish(room, { maker, shelf }) {
    Object.assign(room, { maker, shelf, body: maker.crew.group });
    room.content.add(maker.group, shelf); this.everything.push(room.body);
    if (!room.away) room.wanted = 1;
    this.shadows.stir(room.key);
  }

  empty(room) {
    room.content.clear();
    this.everything = this.everything.filter((o) => o !== room.body && o !== room.plate);
    room.plate?.removeFromParent();
    Object.assign(room, { maker: null, shelf: null, body: null, plate: null, who: null, name: '', shade: null, wanted: DARK, gateTo: 0, away: false, place: room, ...EMPTY });
    this.shadows.stir(room.key);
  }

  namePlate(room, plate) {
    if (room.plate) { room.plate.removeFromParent(); this.everything = this.everything.filter((o) => o !== room.plate); }
    room.plate = plate; this.scene.add(plate); this.everything.push(plate);
  }

  // set: the baked aisle. parts: everything on its shelves. light: { grids, spot } of the aisle. stock: shop/store.js
  addStore(set, light, parts, stock) {
    this.store = { set, light, parts, stock }; this.scene.add(set.root, parts); this.everything.push(set.root, parts); this.shadows.addStore(set.root, parts);
  }

  // Everybody who is in this place now. Their numbers are always those of the place they are in (shop/trip.js)
  people(place) { return this.rooms.filter((r) => r.maker?.present && r.place === place).map((r) => r.body); }

  // the lamp for what burns goes where somebody welds or solders
  burn(place) {
    const lamp = this.rooms.find((r) => r.maker && r.place === place)?.maker.crew.fx.lamp;
    this.arc.intensity = lamp?.intensity ?? 0;
    if (lamp?.intensity) { this.arc.position.copy(lamp.position); this.arc.color.copy(lamp.color); this.arc.updateMatrixWorld(); }
  }

  // The floor in front of the house and the cut edges of its walls belong to no room
  addOutside(ground, edges, pits, edgesOfStore) {
    for (const o of this.around ?? []) { o.removeFromParent(); o.geometry.dispose(); o.material.dispose(); }
    this.everything = this.everything.filter((o) => !this.around?.includes(o));
    this.around = [ground, edges, pits, edgesOfStore]; this.ground = ground;
    this.scene.add(...this.around); this.everything.push(...this.around);
    this.outside = { shift: [0, 0], apply: () => {
      this.only(ground, edges, pits, ...(this.store ? [edgesOfStore] : [])); this.set.root.visible = false;
      edgesOfStore.position.set(this.moved[0], 0, this.moved[1]); edgesOfStore.updateMatrixWorld();
    } };
  }

  // ---- whose turn it is. Called for every room twice a picture: for the depth and for the colours

  only(...shown) { for (const o of this.everything) o.visible = shown.includes(o); }


  // The other half of the store is behind the wall between them, unless one looks past the front edge of that wall. (It is not only for
  // speed: the end of its roof reaches a hand's width through the wall)
  isBehindWall(p) {
    const { focus, camera, at } = this;
    if (p === focus || p.row !== this.rows || focus?.row !== this.rows) return false;
    const right = p.col > focus.col, wall = this.aisles[Math.max(p.col, focus.col)].shift[0] + W.x0;
    if (at.x < wall !== right) return false;
    if (at.y > AISLE.front) return true;
    const edge = wall - (right ? W.t + ROOF_OVER : -ROOF_OVER), e = camera.projectionMatrix.elements;
    return [0, AISLE.high + 0.3].every((z) => {
      const { x, z: depth } = _edge.set(edge, AISLE.front - 0.2, p.shift[1] + z).applyMatrix4(camera.matrixWorldInverse);
      const across = (e[0] * x + e[8] * depth) / -depth;       // -1 at the left end of the picture, 1 at the right
      return depth >= 0 || (right ? across : -across) > 1.02;
    });
  }

  turnToRoom(r) {
    const { set } = this, own = set.own, lift = this.lifts[r.col], up = lift.z - r.shift[1], last = r.col === this.cols - 1;
    // as long as the store is not there yet the lift would stand on a bare roof
    const hasLift = Math.min(this.rows - 1, Math.round(lift.z / SZ)) === r.row && (this.store || lift.z < this.rows * SZ - 0.01);
    this.only(r.content, r.plate, ...this.people(r)); this.burn(r); set.root.visible = true;
    if (r.here < 0.5) this.only(...(r.plate ? [r.plate] : []));
    r.shelf?.force(r.near); set.whole(this.far);
    fades.uFade.value.set(r.fade);
    const wanted = { plate: false, tools: false, lift: hasLift, end: last };
    set.show((tag) => r.fade[tagNumber(tag)] > 0.004 && (wanted[tag] ?? true));
    set.move('back', this.sunk(r)); set.tags.get('ceiling').position.x = this.moved[0]; set.move('ceiling', this.moved[1]);
    set.move('lift', up); set.move('gate', r.gate * (GATE.h + 0.02));
    own.uOwn.value.set(r.own); own.uWall.value.set(r.wall); own.uFelt.value.set(r.felt); set.lit(r.lit * this.bright);
    own.uStreet.value = STREET * this.street * r.lit;
    own.uLift.value.set(LIFT_LAMP[0], LIFT_LAMP[1], LIFT_LAMP[2] + up, 1.7);
    own.tShade.value = r.shade?.texture ?? null; own.uShadeBox.value.copy(SHADE_BOX); if (!r.shade) own.uShadeBox.value.set(99, 99, 1, 1);
    this.light.turnTo({ lit: r.lit * this.bright });
  }

  turnToAisle(a) {
    const { set, parts, light, stock } = this.store, own = set.own;
    // Where two halves meet stands one wall, and only the side that belongs to a half has light in it: the back of it is black. So the
    // wall is that of the half one looks from
    const rightOf = (col) => this.at.x >= this.aisles[col].shift[0] + W.x0;
    const left = a.col === 0 || rightOf(a.col), right = a.col === this.cols - 1 || !rightOf(a.col + 1);
    const shown = { sign: a.col === 0, 'aisle-left': left, 'aisle-between': left && a.col > 0, 'aisle-end': right };
    this.only(set.root, parts, a.content, ...this.people(a)); this.burn(a); this.set.root.visible = false; stock.turnTo(a);
    fades.uFade.value.set(a.fade);
    set.show((tag) => shown[tag] ?? true);
    if (this.far) parts.force(false); else parts.update(this.eyeFrom(a.shift));
    set.whole(this.far); set.lit(a.lit);
    own.uLift.value.set(0, 0, 0, 0); own.uStreet.value = 0.5 * STREET * this.street * a.lit; own.uShadeBox.value.set(99, 99, 1, 1);
    this.light.turnTo({ lit: a.lit, sun: false, spot: light.spot, grids: light.grids });
  }

  // the camera as it stands to a room that has been moved to zero
  eyeFrom([x, z]) {
    this.eyeAt.position.set(this.at.x - x, this.at.y, this.at.z - z); this.eyeAt.updateMatrixWorld(); return this.eyeAt;
  }

  shadowsOf(place) {
    const fine = place === this.fine, people = this.people(place), moving = fine ? people.length > 0 : place === this.redraw;
    // in the store there is no sun: the lamp at the shelves draws the shadow of whoever is up there
    const store = place.row === this.rows ? { version: this.store.stock.version, people, lamp: moving && people.length > 0 } : null;
    this.shadows.use(place.key, fine ? 'fine' : 'far', moving, { store });
    if (fine) this.picture.airSun = this.shadows.sun.shadow.map.depthTexture;
  }

  // ---- every frame

  update(dt, eye) {
    this.follow();
    this.at = eye.now.at.clone(); this.street = smoothstep(eye.away(this.at), 1.5, 12); this.bright = lerp(1, HOME_LIGHT, this.street);
    // the store is dark as long as nobody is up there, unless somebody comes to look at the shelves
    const wanted = (place) => (place === this.focus && place.row === this.rows && !this.far ? Math.max(place.wanted, LOOKED) : place.wanted);
    for (const place of [...this.rooms, ...this.aisles]) place.lit = towards(place.lit, wanted(place), (dt * (1 - DARK)) / SWITCH);
    for (const r of this.rooms) r.gate = towards(r.gate, r.gateTo, dt / 0.7);
    for (const lift of this.lifts) lift.z = towards(lift.z, lift.to, dt * 1.6);
    this.openWalls(eye); this.choosePasses(eye);
  }

  // Side walls between the camera and what it looks at open, and with them the whole neighbour that stands in the way. A ceiling
  // never does: the camera does not get high enough above a room (eye.js) for it to hide the bench.
  // On the way from one room to the next it goes along the open front, where nothing is in the way: nothing opens until it goes in.
  // (The room one came from used to vanish at once, with the lift beside it, and one flew past an empty dark gap.)
  openWalls(eye) {
    const { focus } = this, at = eye.now.at, { along, age, seconds } = eye.flight ?? {}, arrived = along ? smoothstep(age / seconds, 0.8, 1) : 1;
    const near = (1 - smoothstep(eye.away(at), 6, 9)) * arrived;                              // from across the street nothing opens either
    const open = focus ? this.wallsOf(focus, at) : { left: 1, right: 1 };
    const beside = { left: lerp(1, open.left, near), right: lerp(1, open.right, near) };
    for (const r of this.rooms) {
      const own = r === focus ? beside : { left: 1, right: 1 };
      r.here = !focus || r.col === focus.col ? 1 : r.col < focus.col ? beside.left : beside.right;
      r.fade.fill(r.here);
      const fade = (tag, k) => { r.fade[tagNumber(tag)] = Math.min(r.here, k); };
      fade('left', own.left); fade('front', this.wallsOf(r, at).front);
      for (const tag of ['right', 'gate', 'shaft', 'end', 'lift']) fade(tag, own.right);
    }
    for (const a of this.aisles) { a.here = 1; a.fade.fill(1); }
  }

  // for every wall of a room that can be in the way: 1 there, 0 gone
  wallsOf(r, c) {
    const x = c.x - r.shift[0], z = c.z - r.shift[1], [, my, mz] = MIDDLE, far = (wall) => Math.hypot(x - wall, c.y - my, z - mz);
    const inside = x > W.x0 && x < W.x1 && z > 0 && z < W.h;
    return {
      left: wallThere(x - W.x0, far(W.x0)), right: wallThere(W.x1 - x, far(W.x1)),
      front: inside ? smoothstep(c.y - W.y0, 0.03, 0.28) : 0,
    };
  }

  // From inside a room nothing else can be seen while its walls are there; from inside the store the other aisle, and down the shaft
  // when the lift has gone
  isInSight(p) {
    const { focus } = this;
    if (!focus || p === focus || focus.row < this.rows && Math.min(...Object.values(this.wallsOf(focus, this.at))) < 1) return true;
    if (focus.row < this.rows) return false;
    return p.row === this.rows || (p.col === focus.col && p.row === this.rows - 1 && this.lifts[p.col].z < this.rows * SZ - 0.01);
  }

  choosePasses(eye) {
    const { camera, frustum } = this, away = eye.away(eye.now.at);
    frustum.setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const places = [...this.rooms, ...(this.store ? this.aisles : [])];
    const all = places.filter((p) => p.here > 0.004 && frustum.intersectsBox(p.box) && (away > 0.02 || this.isInSight(p)) && !this.isBehindWall(p));
    this.far = away > COARSE;
    this.fine = away < COARSE ? this.focus : null;
    for (const r of this.rooms) {
      r.near = away < COARSE && r === this.fine;
      r.maker?.coarse?.show(!r.near);
    }
    // one of the small shadow maps is drawn afresh in every picture
    const others = all.filter((p) => p !== this.fine && this.rooms.some((r) => r.maker && r.place === p));
    this.redraw = others.length ? others[this.turn++ % others.length] : null;
    if (this.wasFine !== this.fine) { this.shadows.forget('fine', this.fine?.key); this.wasFine = this.fine; }
    // the room one is in first: what it covers need not be drawn twice
    all.sort((a, b) => a.box.distanceToPoint(this.at) - b.box.distanceToPoint(this.at));
    this.picture.rooms = all.map((p) => p.pass); if (this.outside && away > 0.02) this.picture.rooms.push(this.outside);
    this.picture.rooms.push(...this.beyond);
  }
}
